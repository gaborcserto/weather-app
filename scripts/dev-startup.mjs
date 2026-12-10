import { readFile } from 'node:fs/promises';
import http from 'node:http';
import https from 'node:https';
import { createRequire } from 'node:module';
import { createServer } from 'node:net';
import process from 'node:process';
import { setTimeout as delay } from 'node:timers/promises';
import { pathToFileURL, URL } from 'node:url';

const angularWorkspace = new URL('../apps/frontend/angular.json', import.meta.url);

// Values applied by @angular/build when angular.json leaves them unset.
const angularDevServerDefaults = { host: 'localhost', port: 4200 };
const unspecifiedHosts = new Map([
  ['0.0.0.0', '127.0.0.1'],
  ['::', '::1'],
]);

const pollIntervalMs = 1000;
const probeTimeoutMs = 2000;
const slowStartupMs = 120000;

function originOf({ host, port }, protocol = 'http') {
  const reachable = unspecifiedHosts.get(host) ?? host;

  return `${protocol}://${reachable.includes(':') ? `[${reachable}]` : reachable}:${port}`;
}

/** Mirrors how the Angular dev server resolves its options, including its use of PORT. */
export function frontendAddress(workspace, env) {
  const serve = Object.values(workspace.projects ?? {}).find((project) => project.architect?.serve)
    ?.architect.serve;

  if (!serve) {
    throw new Error('angular.json defines no serve target');
  }

  const options = { ...serve.options, ...serve.configurations?.[serve.defaultConfiguration] };
  const envPort = env.PORT ? Number(env.PORT) : Number.NaN;
  const usesPortVariable = !Number.isNaN(envPort);

  return {
    host: options.host ?? angularDevServerDefaults.host,
    port: usesPortVariable ? envPort : (options.port ?? angularDevServerDefaults.port),
    protocol: options.ssl ? 'https' : 'http',
    usesPortVariable,
  };
}

export function devTargets({ workspace, env, gatewayAddress, serviceAddress, serviceNames }) {
  const { usesPortVariable, ...frontend } = frontendAddress(workspace, env);
  const gateway = gatewayAddress(env);

  return {
    frontend: {
      ...frontend,
      label: usesPortVariable ? 'Angular frontend (port from PORT)' : 'Angular frontend',
      origin: originOf(frontend, frontend.protocol),
    },
    gateway: { ...gateway, label: 'API Gateway', origin: originOf(gateway) },
    services: serviceNames.map((name) => ({
      ...serviceAddress(name, env),
      name,
      label: `${name} service`,
    })),
  };
}

/**
 * Describes each listener that cannot start. A shared port is a conflict even across host names,
 * because names such as localhost and 127.0.0.1 can refer to the same interface.
 */
export async function findPortProblems(listeners, probe = probePort) {
  const problems = [];
  const owners = new Map();

  for (const listener of listeners) {
    const owner = owners.get(listener.port);

    if (owner) {
      problems.push(
        `${listener.label} and ${owner} are both configured for port ${listener.port}.`,
      );
      continue;
    }

    owners.set(listener.port, listener.label);
    const failure = await probe(listener);

    if (failure) {
      problems.push(
        `${listener.label} cannot listen on ${listener.host}:${listener.port}: ${failure}.`,
      );
    }
  }

  return problems;
}

function probePort({ host, port }) {
  return new Promise((resolve) => {
    const server = createServer();

    server.once('error', (error) =>
      resolve(error.code === 'EADDRINUSE' ? 'port is already in use' : error.message),
    );
    server.listen({ host, port, exclusive: true }, () => server.close(() => resolve(undefined)));
  });
}

/** Resolves to undefined for HTTP 200, otherwise to a short reason such as a status or error code. */
export function probeUrl(url) {
  const { get } = url.startsWith('https:') ? https : http;

  return new Promise((resolve) => {
    const request = get(url, { timeout: probeTimeoutMs }, (response) => {
      response.resume();
      resolve(response.statusCode === 200 ? undefined : `HTTP ${response.statusCode}`);
    });

    request.once('timeout', () =>
      request.destroy(new Error(`no response within ${probeTimeoutMs} ms`)),
    );
    request.once('error', (error) => resolve(error.code ?? error.message));
  });
}

/** Gateway readiness covers every service; the ping routes name the service that is not reachable. */
export function readinessChecks(targets) {
  return [
    { name: 'API Gateway readiness', url: `${targets.gateway.origin}/api/ready` },
    ...targets.services.map((service) => ({
      name: `${service.label} via Gateway`,
      url: `${targets.gateway.origin}/api/v1/${service.name}/ping`,
    })),
    { name: 'Angular frontend', url: `${targets.frontend.origin}/` },
    { name: 'Frontend /api proxy', url: `${targets.frontend.origin}/api/ready` },
  ];
}

/** Polls until every check succeeds; reports outstanding failures once startup is slow. */
export async function waitUntilReady(
  checks,
  { log, check = probeUrl, now = Date.now, intervalMs = pollIntervalMs },
) {
  const started = now();
  let reportedSlow = false;

  for (;;) {
    const results = await Promise.all(checks.map((item) => check(item.url)));
    const failing = checks.flatMap((item, index) =>
      results[index] ? [`${item.name} (${item.url}): ${results[index]}`] : [],
    );

    if (!failing.length) {
      return;
    }

    if (!reportedSlow && now() - started >= slowStartupMs) {
      reportedSlow = true;
      log(
        [`Not ready after ${slowStartupMs / 1000} s; still waiting for:`, ...failing].join('\n  '),
      );
    }

    await delay(intervalMs);
  }
}

export function formatSummary(targets, docsAvailable) {
  const docs = docsAvailable ? `${targets.gateway.origin}/api/docs` : 'not available';
  const rows = [
    ['Frontend', `${targets.frontend.origin}/`],
    ['API Gateway', `${targets.gateway.origin}/api`],
    ['Swagger', docs],
    ['Status', 'ready (gateway, all services and frontend proxy)'],
  ];
  const width = Math.max(...rows.map(([label]) => label.length));

  return [
    '',
    'Development environment ready',
    ...rows.map(([label, value]) => `  ${label.padEnd(width)}  ${value}`),
    '',
  ].join('\n');
}

async function loadTargets(env) {
  const require = createRequire(import.meta.url);
  const { gatewayAddress, serviceAddress } = require('@weather-news/backend-common');
  const { serviceNames } = require('@weather-news/contracts');
  const workspace = JSON.parse(await readFile(angularWorkspace, 'utf8'));

  return devTargets({ workspace, env, gatewayAddress, serviceAddress, serviceNames });
}

async function preflight(targets, log) {
  const listeners = [targets.frontend, targets.gateway, ...targets.services];
  const problems = await findPortProblems(listeners);

  if (!problems.length) {
    log(`Ports available: ${listeners.map(({ host, port }) => `${host}:${port}`).join(', ')}`);

    return 0;
  }

  for (const problem of problems) {
    log(`Startup blocked: ${problem}`);
  }

  log('Stop the conflicting process or change the configured host and port settings.');

  return 1;
}

/** Ctrl+C ends this task through Node's default signal handling, like the other Turborepo tasks. */
async function status(targets, log) {
  log(`Waiting for readiness: ${targets.frontend.origin}/ and ${targets.gateway.origin}/api/ready`);
  await waitUntilReady(readinessChecks(targets), { log });

  const docsFailure = await probeUrl(`${targets.gateway.origin}/api/openapi.json`);
  log(formatSummary(targets, docsFailure === undefined));

  return 0;
}

const commands = { preflight, status };

function writeLine(text) {
  process.stdout.write(`${text}\n`);
}

async function main([command]) {
  const run = Object.hasOwn(commands, command) ? commands[command] : undefined;

  if (!run) {
    process.stderr.write('Usage: node scripts/dev-startup.mjs <preflight|status>\n');

    return 2;
  }

  try {
    return await run(await loadTargets(process.env), writeLine);
  } catch (error) {
    process.stderr.write(`Development startup ${command} failed: ${error.message}\n`);

    return 1;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exitCode = await main(process.argv.slice(2));
}
