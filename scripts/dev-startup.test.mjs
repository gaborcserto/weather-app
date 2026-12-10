import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer as createHttpServer } from 'node:http';
import { createServer } from 'node:net';
import test from 'node:test';

import {
  devTargets,
  findPortProblems,
  formatSummary,
  frontendAddress,
  probeUrl,
  readinessChecks,
  waitUntilReady,
} from './dev-startup.mjs';

const serveTarget = (serve) => ({ projects: { web: { architect: { serve } } } });

function targetsFor(env, serve = {}) {
  return devTargets({
    workspace: serveTarget(serve),
    env,
    gatewayAddress: (source) => ({
      host: source.HOST ?? '127.0.0.1',
      port: Number(source.PORT ?? 3000),
    }),
    serviceAddress: (name) => ({ host: '127.0.0.1', port: name === 'weather' ? 3001 : 3002 }),
    serviceNames: ['weather', 'news'],
  });
}

async function listen(server) {
  server.listen({ host: '127.0.0.1', port: 0 });
  await once(server, 'listening');

  return server.address().port;
}

test('resolves the frontend address like the Angular dev server', () => {
  assert.deepEqual(frontendAddress(serveTarget({}), {}), {
    host: 'localhost',
    port: 4200,
    protocol: 'http',
    usesPortVariable: false,
  });

  const configured = serveTarget({
    defaultConfiguration: 'development',
    options: { host: '127.0.0.1', port: 4300 },
    configurations: { development: { port: 4400, ssl: true }, production: { port: 4500 } },
  });

  assert.deepEqual(frontendAddress(configured, {}), {
    host: '127.0.0.1',
    port: 4400,
    protocol: 'https',
    usesPortVariable: false,
  });
  assert.equal(frontendAddress(configured, { PORT: '5000' }).port, 5000);
  assert.equal(frontendAddress(configured, { PORT: 'not-a-port' }).port, 4400);
  assert.throws(() => frontendAddress({ projects: {} }, {}), /no serve target/);
});

test('derives browsable origins and labels from the configured addresses', () => {
  const targets = targetsFor({ HOST: '0.0.0.0', PORT: '3100' }, { options: { host: '::' } });

  assert.equal(targets.gateway.origin, 'http://127.0.0.1:3100');
  assert.equal(targets.frontend.origin, 'http://[::1]:3100');
  assert.equal(targets.frontend.label, 'Angular frontend (port from PORT)');
  assert.deepEqual(
    targets.services.map(({ label, port }) => `${label}:${port}`),
    ['weather service:3001', 'news service:3002'],
  );
  assert.deepEqual(
    readinessChecks(targets).map(({ url }) => url),
    [
      'http://127.0.0.1:3100/api/ready',
      'http://127.0.0.1:3100/api/v1/weather/ping',
      'http://127.0.0.1:3100/api/v1/news/ping',
      'http://[::1]:3100/',
      'http://[::1]:3100/api/ready',
    ],
  );
});

test('reports shared ports and unavailable listeners without probing duplicates', async () => {
  const probed = [];
  const problems = await findPortProblems(
    [
      { label: 'Frontend', host: 'localhost', port: 4200 },
      { label: 'Gateway', host: '127.0.0.1', port: 4200 },
      { label: 'Weather', host: '127.0.0.1', port: 3001 },
    ],
    async ({ port }) => {
      probed.push(port);

      return port === 3001 ? 'port is already in use' : undefined;
    },
  );

  assert.deepEqual(probed, [4200, 3001]);
  assert.deepEqual(problems, [
    'Gateway and Frontend are both configured for port 4200.',
    'Weather cannot listen on 127.0.0.1:3001: port is already in use.',
  ]);
});

test('detects a port that another process already holds', async (t) => {
  const holder = createServer();
  t.after(() => holder.close());
  const port = await listen(holder);

  assert.deepEqual(await findPortProblems([{ label: 'Gateway', host: '127.0.0.1', port }]), [
    `Gateway cannot listen on 127.0.0.1:${port}: port is already in use.`,
  ]);

  holder.close();
  await once(holder, 'close');

  assert.deepEqual(await findPortProblems([{ label: 'Gateway', host: '127.0.0.1', port }]), []);
});

test('accepts only HTTP 200 and describes refused connections', async (t) => {
  const server = createHttpServer((request, response) => {
    response.statusCode = request.url === '/ready' ? 200 : 503;
    response.end();
  });
  t.after(() => server.close());
  const origin = `http://127.0.0.1:${await listen(server)}`;

  assert.equal(await probeUrl(`${origin}/ready`), undefined);
  assert.equal(await probeUrl(`${origin}/other`), 'HTTP 503');

  const unused = createServer();
  const unusedPort = await listen(unused);
  unused.close();
  await once(unused, 'close');

  assert.equal(await probeUrl(`http://127.0.0.1:${unusedPort}/ready`), 'ECONNREFUSED');
});

test('waits for every check and reports outstanding failures once startup is slow', async () => {
  const checks = [
    { name: 'Gateway', url: 'gateway' },
    { name: 'Frontend', url: 'frontend' },
  ];
  const clock = [0, 60000, 120000, 180000];
  let attempt = 0;
  const logged = [];

  await waitUntilReady(checks, {
    log: (line) => logged.push(line),
    now: () => clock.shift() ?? 240000,
    intervalMs: 0,
    check: async (url) => {
      const pending = url === 'gateway' ? attempt < 3 : attempt < 1;
      attempt += url === 'frontend' ? 1 : 0;

      return pending ? 'HTTP 503' : undefined;
    },
  });

  assert.deepEqual(logged, [
    'Not ready after 120 s; still waiting for:\n  Gateway (gateway): HTTP 503',
  ]);
});

test('formats a summary with documentation only when it is served', () => {
  const targets = targetsFor({});
  const summary = formatSummary(targets, true);

  assert.match(summary, /Frontend {5}http:\/\/localhost:4200\//);
  assert.match(summary, /API Gateway {2}http:\/\/127\.0\.0\.1:3000\/api/);
  assert.match(summary, /Swagger {6}http:\/\/127\.0\.0\.1:3000\/api\/docs/);
  assert.match(formatSummary(targets, false), /Swagger {6}not available/);
});
