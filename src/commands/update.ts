import { spawn } from 'node:child_process';
import { realpathSync } from 'node:fs';
import { join, sep } from 'node:path';
import { REPO } from '../core/constants.js';
import { installDir, type Env } from '../core/paths.js';
import { isNewer } from '../core/semver.js';
import { fetchLatestVersion } from '../core/update-check.js';

export interface UpdateIO {
  out(text: string): void;
  err(text: string): void;
}

export interface UpdateOptions {
  currentVersion: string;
  /** Real path of the running cli.js, used to tell an installer-managed copy from a dev checkout. */
  scriptPath: string;
  checkOnly: boolean;
  env?: Env;
  fetchFn?: typeof fetch;
  runInstaller?: (script: string, env: Env) => Promise<number>;
  io?: UpdateIO;
}

const REQUEST_TIMEOUT_MS = 10_000;

const defaultIO: UpdateIO = {
  out: (text) => process.stdout.write(`${text}\n`),
  err: (text) => process.stderr.write(`${text}\n`),
};

/** True when this copy of clonk lives under the directory install.sh manages. */
export function isInstallerManaged(scriptPath: string, env: Env = process.env): boolean {
  let versions = join(installDir(env), 'versions');
  try {
    versions = realpathSync(versions);
  } catch {
    // the directory does not exist, so nothing can be installed there
    return false;
  }
  return scriptPath.startsWith(versions + sep);
}

function runBash(script: string, env: Env): Promise<number> {
  return new Promise((resolve, reject) => {
    const child = spawn('bash', ['-s'], { stdio: ['pipe', 'inherit', 'inherit'], env });
    child.on('error', reject);
    child.on('close', (code) => resolve(code ?? 1));
    child.stdin.end(script);
  });
}

/** Implements `clonk update`. Returns the process exit code. */
export async function runUpdate(options: UpdateOptions): Promise<number> {
  const env = options.env ?? process.env;
  const io = options.io ?? defaultIO;
  const fetchFn = options.fetchFn ?? fetch;

  const latest = await fetchLatestVersion(fetchFn, REQUEST_TIMEOUT_MS);
  if (latest === null) {
    io.err(
      'clonk: could not look up the latest release. Are you offline, or rate-limited by GitHub?',
    );
    return 1;
  }
  if (!isNewer(latest, options.currentVersion)) {
    io.out(`clonk ${options.currentVersion} is up to date.`);
    return 0;
  }
  io.out(`clonk ${latest} is available (you have ${options.currentVersion}).`);
  if (options.checkOnly) return 0;

  if (!isInstallerManaged(options.scriptPath, env)) {
    io.err(
      `clonk: this copy (${options.scriptPath}) was not installed by install.sh, so it will not be replaced.\n` +
        `Update it the way you installed it, or install the release with:\n` +
        `  curl -fsSL https://raw.githubusercontent.com/${REPO}/main/install.sh | bash`,
    );
    return 1;
  }

  // `latest` is validated semver (see fetchLatestVersion), so it is safe in a URL. The script comes
  // from the tag being installed, so it is exactly the code in that release.
  const url = `https://raw.githubusercontent.com/${REPO}/v${latest}/install.sh`;
  let script: string;
  try {
    const response = await fetchFn(url, { signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    script = await response.text();
  } catch (error) {
    io.err(`clonk: could not download the installer from ${url}: ${String(error)}`);
    return 1;
  }
  if (!script.startsWith('#!')) {
    io.err(`clonk: ${url} did not return a shell script; refusing to run it.`);
    return 1;
  }

  const run = options.runInstaller ?? runBash;
  return run(script, { ...env, CLONK_VERSION: latest });
}
