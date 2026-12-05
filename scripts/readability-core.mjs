import ts from 'typescript';

import { parseSource, syntaxSignature } from './readability/syntax.mjs';

function boundaries(text, filename = 'fixture.tsx') {
  const source = parseSource(text, filename);

  const gaps = [];

  for (let index = 1; index < source.statements.length; index++) {
    const previous = source.statements[index - 1];
    const current = source.statements[index];

    if (
      !ts.isFunctionDeclaration(previous) ||
      !previous.body ||
      !ts.isFunctionDeclaration(current) ||
      !current.body
    ) {
      continue;
    }

    const start = previous.end;
    const end = current.getStart(source);
    const gap = text.slice(start, end);
    const scanner = ts.createScanner(
      ts.ScriptTarget.Latest,
      false,
      ts.LanguageVariant.Standard,
      gap,
    );
    let whitespace = '';
    let hasComment = false;

    while (scanner.scan() !== ts.SyntaxKind.EndOfFileToken) {
      if (
        scanner.getToken() === ts.SyntaxKind.SingleLineCommentTrivia ||
        scanner.getToken() === ts.SyntaxKind.MultiLineCommentTrivia
      ) {
        hasComment = true;
        whitespace += '\u0000';
      } else {
        whitespace += scanner.getTokenText();
      }
    }

    if (!/\n[^\S\r\n]*\r?\n/.test(whitespace)) {
      gaps.push({ start, end, fixable: !hasComment && gap.includes('\n') });
    }
  }

  return gaps;
}

function format(text, filename = 'fixture.tsx') {
  const fixed = boundaries(text, filename)
    .filter((gap) => gap.fixable)
    .sort((a, b) => b.start - a.start)
    .reduce((result, gap) => {
      const whitespace = result.slice(gap.start, gap.end);
      const newline = whitespace.includes('\r\n') ? '\r\n' : '\n';
      const indent = whitespace.slice(whitespace.lastIndexOf('\n') + 1);

      return result.slice(0, gap.start) + newline + newline + indent + result.slice(gap.end);
    }, text);

  return syntaxSignature(text, filename) === syntaxSignature(fixed, filename) ? fixed : text;
}

export { boundaries, format };
