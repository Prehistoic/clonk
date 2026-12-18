import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  type ToolInstallProgress,
  applyToolInstall,
  externalManifests,
  planToolInstall,
  planToolSetup,
} from '../src/core/tool-setup.js';
import { type Exec, loadToolchain } from '../src/core/toolchain.js';

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'clonk-setup-'));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

/** A download that must never reach the network. */
const offline = (): { fetch: typeof fetch; binDir: string; arch: string } => ({
  fetch: () => Promise.reject(new Error('offline')),
  binDir: join(dir, 'bin'),
  arch: 'x64',
});
const absent: Exec = () => Promise.resolve({ code: 127, output: '' });
const present: Exec = () => Promise.resolve({ code: 0, output: 'x 99.0.0' });
/** Everything is missing; uv commands run and exit with `code`. */
const installer =
  (code: number, ran: string[] = []): Exec =>
  (argv) => {
    if (argv[0] !== 'uv') return Promise.resolve({ code: 127, output: '' });
    ran.push(argv.join(' '));
    return Promise.resolve({ code, output: 'boom\n' });
  };

describe('planToolSetup', () => {
  it('has nothing to write without a toolchain', async () => {
    const setup = await planToolSetup(null, dir);
    expect(setup.tools).toEqual([]);
    expect(setup.declarations.size).toBe(0);
  });

  it('lists the lines clonk writes and the manifests the install command writes', async () => {
    const python = await planToolSetup(await loadToolchain('python'), dir);
    expect([...python.declarations.keys()]).toEqual(['requirements-dev.txt']);
    expect(externalManifests(python, dir, new Set())).toEqual([]);

    writeFileSync(join(dir, 'pyproject.toml'), '[project]\nname = "x"\n');
    const uv = await planToolSetup(await loadToolchain('python'), dir);
    expect(uv.declarations.size).toBe(0);
    expect(externalManifests(uv, dir, new Set())).toEqual([
      { path: 'pyproject.toml', exists: true },
    ]);

    const rust = await planToolSetup(await loadToolchain('rust'), dir);
    expect(externalManifests(rust, dir, new Set())).toEqual([
      { path: 'rust-toolchain.toml', exists: false },
    ]);
    // It is a template file, so it is already in the plan.
    expect(externalManifests(rust, dir, new Set(['rust-toolchain.toml']))).toEqual([]);
  });
});

describe('planToolInstall', () => {
  it('has nothing to do when every tool is installed and declared', async () => {
    writeFileSync(
      join(dir, 'go.mod'),
      `module x\n\ntool (\n\tgithub.com/golangci/golangci-lint/cmd/golangci-lint\n\tgithub.com/securego/gosec/v2/cmd/gosec\n\tgolang.org/x/vuln/cmd/govulncheck\n)\n`,
    );
    const setup = await planToolSetup(await loadToolchain('go'), dir);
    expect((await planToolInstall(setup, dir, present)).nothingToDo).toBe(true);
  });

  it('previews the commands and downloads, and leaves tools without a recipe to the user', async () => {
    const setup = await planToolSetup(await loadToolchain('go'), dir);
    const plan = await planToolInstall(setup, dir, absent);
    expect(plan.manual.map((tool) => tool.id)).toEqual(['gofmt', 'go-vet', 'go-test']);
    expect(plan.preview).toContain('  go install tool');
    expect(plan.preview.at(-1)).toBe('  download betterleaks (SHA-256 checked) into ~/.local/bin');
    expect(plan.downloads.map((d) => d.id)).toEqual(['betterleaks']);
  });
});

describe('applyToolInstall', () => {
  it('runs each command once, in order, and reports progress', async () => {
    writeFileSync(join(dir, 'pyproject.toml'), '[project]\nname = "x"\n');
    const ran: string[] = [];
    const setup = await planToolSetup(await loadToolchain('python'), dir);
    const plan = await planToolInstall(setup, dir, installer(0, ran));
    const progress: ToolInstallProgress[] = [];
    const results = await applyToolInstall(
      plan,
      dir,
      { exec: installer(0, ran), download: offline() },
      (p) => progress.push(p),
    );
    expect(results.slice(0, -1).every((r) => r.ok)).toBe(true);
    expect(ran.filter((line) => line === 'uv add --dev ruff')).toHaveLength(1);
    expect(progress[0]).toEqual({
      level: 'info',
      text: 'Installing ruff, ruff-format: uv add --dev ruff',
    });
  });

  it('reports a failing install and carries on, never throwing', async () => {
    const setup = await planToolSetup(await loadToolchain('python'), dir);
    const plan = await planToolInstall(setup, dir, installer(1));
    const progress: ToolInstallProgress[] = [];
    const download = offline();
    const results = await applyToolInstall(plan, dir, { exec: installer(1), download }, (p) =>
      progress.push(p),
    );
    expect(results.length).toBe(plan.commands.length + 1);
    expect(results.every((r) => !r.ok)).toBe(true);
    expect(progress.filter((p) => p.level === 'warn').map((p) => p.text)).toEqual(
      results.map((r) => r.failure),
    );
    expect(results[0]?.failure).toBe('uv venv --allow-existing failed: boom');
    expect(results.at(-1)?.failure).toBe('betterleaks was not installed: offline');
  });
});
