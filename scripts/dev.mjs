import { spawn } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import process from 'node:process';
import { pathToFileURL, URL } from 'node:url';
import { parseEnv } from 'node:util';

const rootEnvFile = new URL('../.env', import.meta.url);

/** The Turborepo invocations of `npm run dev`; each runs only after the previous one succeeded. */
export const devCommands = ['turbo run dev:preflight', 'turbo run dev dev:status'];

/**
 * Adds the variables of a dotenv document that `target` does not define yet, so values set in the
 * shell keep precedence over the file. Returns the names that were added.
 */
export function applyEnvironment(document, target) {
  const added = [];

  for (const [name, value] of Object.entries(parseEnv(document))) {
    if (target[name] === undefined) {
      target[name] = value;
      added.push(name);
    }
  }

  return added;
}

/** The file's text, or null when it does not exist. */
async function readOptional(file) {
  try {
    return await readFile(file, 'utf8');
  } catch (error) {
    if (error.code === 'ENOENT') {
      return null;
    }

    throw error;
  }
}

function runCommand(command, env) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, { env, shell: true, stdio: 'inherit' });
    const stop = () => child.kill('SIGTERM');

    process.once('SIGTERM', stop);
    child.once('error', reject);
    child.once('exit', (code, signal) => {
      process.off('SIGTERM', stop);
      resolve(code ?? (signal ? 1 : 0));
    });
  });
}

/**
 * Loads the optional root `.env` into `env`, then runs the commands in order with it and returns
 * the first non-zero exit code, or 0.
 */
export async function runDev({
  envFile = rootEnvFile,
  commands = devCommands,
  env = process.env,
  log = (text) => process.stdout.write(`${text}\n`),
} = {}) {
  const document = await readOptional(envFile);

  if (document === null) {
    log('No .env file found; using the process environment only.');
  } else {
    const added = applyEnvironment(document, env);
    log(
      `Loaded ${added.length} setting(s) from .env; values already set in the shell take precedence.`,
    );
  }

  for (const command of commands) {
    const code = await runCommand(command, env);

    if (code !== 0) {
      return code;
    }
  }

  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  // Ctrl+C reaches every process of the terminal; wait until Turborepo has stopped its tasks.
  process.on('SIGINT', () => {});

  try {
    process.exitCode = await runDev();
  } catch (error) {
    process.stderr.write(`Development startup failed: ${error.message}\n`);
    process.exitCode = 1;
  }
}
