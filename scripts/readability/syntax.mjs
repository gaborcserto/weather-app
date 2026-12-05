import ts from 'typescript';

function parseSource(text, filename) {
  const source = ts.createSourceFile(filename, text, ts.ScriptTarget.Latest, true);

  if (source.parseDiagnostics.length) {
    const diagnostic = source.parseDiagnostics[0];
    const location = source.getLineAndCharacterOfPosition(diagnostic.start ?? 0);
    throw Object.assign(
      new SyntaxError(
        `Cannot inspect invalid syntax in ${filename}: ${ts.flattenDiagnosticMessageText(diagnostic.messageText, ' ')}`,
      ),
      { line: location.line + 1, column: location.character + 1 },
    );
  }

  return source;
}

function syntaxSignature(text, filename) {
  const source = ts.createSourceFile(filename, text, ts.ScriptTarget.Latest, true);

  if (source.parseDiagnostics.length) {
    return undefined;
  }

  const nodes = [];

  function visit(node) {
    nodes.push(node.kind);
    ts.forEachChild(node, visit);
    nodes.push(-1);
  }

  visit(source);
  const scanner = ts.createScanner(ts.ScriptTarget.Latest, true, source.languageVariant, text);
  const tokens = [];

  while (scanner.scan() !== ts.SyntaxKind.EndOfFileToken) {
    tokens.push([scanner.getToken(), scanner.getTokenText()]);
  }

  return JSON.stringify([nodes, tokens]);
}

export { parseSource, syntaxSignature };
