import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { isInstallerManaged, runUpdate } from '../src/commands/update.js';

let dir: string;
let installed: string;

beforeEach(() => {
  dir = realpathSync(mkdtempSync(join(tmpdir(), 'clonk-cmd-')));
  installed = join(dir, 'data', 'versions', '1.0.0', 'dist');
  mkdirSync(installed, { recursive: true });
  writeFileSync(join(installed, 'cli.js'), '');
});

afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

function makeIO() {
  const lines: { out: string[]; err: string[] } = { out: [], err: [] };
  return {
    lines,
    io: { out: (t: string) => lines.out.push(t), err: (t: string) => lines.err.push(t) },
  };
}

/** Fake GitHub: the API returns `tag`; raw.githubusercontent returns `script`. */
function github(tag: string | null, script = '#!/usr/bin/env bash\necho hi\n') {
  return vi.fn<typeof fetch>(async (input) => {
    const url = String(input);
    if (url.includes('api.github.com')) {
      return tag === null
        ? new Response('nope', { status: 500 })
        : Response.json({ tag_name: tag });
    }
    return new Response(script);
  });
}

const env = () => ({ CLONK_HOME: join(dir, 'data') });

function run(overrides: Partial<Parameters<typeof runUpdate>[0]> = {}) {
  const { io, lines } = makeIO();
  const runInstaller = vi.fn(async () => 0);
  const promise = runUpdate({
    currentVersion: '1.0.0',
    scriptPath: join(installed, 'cli.js'),
    checkOnly: false,
    env: env(),
    fetchFn: github('v1.1.0'),
    runInstaller,
    io,
    ...overrides,
  });
  return { promise, lines, runInstaller };
}

describe('isInstallerManaged', () => {
  it('recognises a copy under the installer directory', () => {
    expect(isInstallerManaged(join(installed, 'cli.js'), env())).toBe(true);
  });

  it('rejects a dev checkout and a missing install directory', () => {
    expect(isInstallerManaged('/home/me/clonk/dist/cli.js', env())).toBe(false);
    expect(isInstallerManaged(join(installed, 'cli.js'), { CLONK_HOME: join(dir, 'none') })).toBe(
      false,
    );
  });

  it('does not accept a sibling directory that merely shares the prefix', () => {
    const sibling = join(dir, 'data', 'versions-evil', 'cli.js');
    expect(isInstallerManaged(sibling, env())).toBe(false);
  });
});

describe('runUpdate', () => {
  it('runs the installer pinned to the new release tag', async () => {
    const fetchFn = github('v1.1.0');
    const { promise, runInstaller } = run({ fetchFn });
    expect(await promise).toBe(0);

    const urls = fetchFn.mock.calls.map(([input]) => String(input));
    expect(urls).toContain('https://raw.githubusercontent.com/Prehistoic/clonk/v1.1.0/install.sh');
    expect(runInstaller).toHaveBeenCalledTimes(1);
    const [script, installerEnv] = runInstaller.mock.calls[0] as unknown as [
      string,
      Record<string, string>,
    ];
    expect(script).toContain('echo hi');
    expect(installerEnv['CLONK_VERSION']).toBe('1.1.0');
  });

  it('reports up to date and does nothing', async () => {
    const { promise, lines, runInstaller } = run({ fetchFn: github('v1.0.0') });
    expect(await promise).toBe(0);
    expect(lines.out.join('\n')).toContain('up to date');
    expect(runInstaller).not.toHaveBeenCalled();
  });

  it('--check reports an available version without installing', async () => {
    const { promise, lines, runInstaller } = run({ checkOnly: true });
    expect(await promise).toBe(0);
    expect(lines.out.join('\n')).toContain('1.1.0 is available');
    expect(runInstaller).not.toHaveBeenCalled();
  });

  it('refuses to replace a copy the installer does not manage', async () => {
    const { promise, lines, runInstaller } = run({ scriptPath: '/home/me/clonk/dist/cli.js' });
    expect(await promise).toBe(1);
    expect(lines.err.join('\n')).toContain('not installed by install.sh');
    expect(lines.err.join('\n')).toContain('install.sh | bash');
    expect(runInstaller).not.toHaveBeenCalled();
  });

  it('fails clearly when GitHub cannot be reached', async () => {
    const { promise, lines, runInstaller } = run({ fetchFn: github(null) });
    expect(await promise).toBe(1);
    expect(lines.err.join('\n')).toContain('could not look up the latest release');
    expect(runInstaller).not.toHaveBeenCalled();
  });

  it('refuses to run a download that is not a shell script', async () => {
    const { promise, lines, runInstaller } = run({ fetchFn: github('v1.1.0', '<html>404</html>') });
    expect(await promise).toBe(1);
    expect(lines.err.join('\n')).toContain('did not return a shell script');
    expect(runInstaller).not.toHaveBeenCalled();
  });

  it('passes through the installer exit code', async () => {
    const { promise } = run({ runInstaller: vi.fn(async () => 3) });
    expect(await promise).toBe(3);
  });
});
