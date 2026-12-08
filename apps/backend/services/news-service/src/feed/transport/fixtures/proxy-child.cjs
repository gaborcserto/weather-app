const { Buffer } = require('node:buffer');
const console = require('node:console');
const { readFileSync } = require('node:fs');
const https = require('node:https');
const process = require('node:process');
const { URL } = require('node:url');
const ts = require('typescript');

// Keep the existing child-only TypeScript loading path so the test runs without a prior build.
require.extensions['.ts'] = (module, filename) => {
  const source = readFileSync(filename, 'utf8');
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      experimentalDecorators: true,
    },
  });

  module._compile(outputText, filename);
};

async function retrieveFeed(port) {
  const dnsPromises = require('node:dns/promises');
  dnsPromises.lookup = async () => [{ address: '127.0.0.1', family: 4 }];

  const request = https.request;
  https.request = (url, options, callback) => {
    const target = new URL(url);
    target.port = port;

    return request(target, options, callback);
  };

  const address = require('../public-address.ts');
  address.isPublicAddress = (value) => value === '127.0.0.1';

  const { NewsSourceRegistry } = require('../../../sources/news-source.registry.ts');
  const { NewsFeedClient } = require('../news-feed.client.ts');
  const registry = new NewsSourceRegistry([
    {
      id: 'test',
      name: 'Test',
      language: 'en',
      category: null,
      region: 'global',
      feedUrl: 'https://feed.test/',
      enabled: true,
      cachePolicy: 'no-store',
    },
  ]);

  const result = await new NewsFeedClient(registry).get('test');

  if (Buffer.from(result.body).toString() !== 'ok') {
    throw new Error('Unexpected feed response in proxy child');
  }
}

retrieveFeed(process.argv[2]).catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
