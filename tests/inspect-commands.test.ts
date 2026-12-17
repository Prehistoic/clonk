import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createFormatter } from '../src/ui/format.js';
import { type Catalog, createCatalog, loadCatalog } from '../src/core/catalog.js';
import { applyInstall, planInstall } from '../src/core/install.js';
import { runDiff } from '../src/commands/diff.js';
import { runDoctor } from '../src/commands/doctor.js';

let root: string;
let catalog: Catalog;
let out: string[];
let err: string[];
const io = () => ({ out: (t: string) => out.push(t), err: (t: string) => err.push(t) });
const text = () => out.join('\n');
const plain = createFormatter({ color: false, width: 80, unicode: false });

async function install(): Promise<void> {
  const components = catalog.components.filter((c) => c.presets.includes('default'));
  await applyInstall(root, await planInstall(root, components), {
    clonkVersion: '0.4.0',
    config: {
      schemaVersion: 1,
      preset: 'default',
      scm: 'github',
      stack: null,
      profile: 'standard',
    },
  });
}
const write = (p: string, c: string) => {
  mkdirSync(dirname(join(root, p)), { recursive: true });
  writeFileSync(join(root, p), c);
};

beforeEach(async () => {
  root = mkdtempSync(join(tmpdir(), 'clonk-cmd-'));
  catalog = await loadCatalog();
  out = [];
  err = [];
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

describe('commands in a project without clonk', () => {
  it('all say to run init and fail', async () => {
    expect(await runDiff(root, undefined, { catalog, io: io() })).toBe(1);
    expect(await runDoctor(root, { catalog, io: io() })).toBe(1);
    expect(text()).toContain('clonk init');
  });
});

describe('runDiff', () => {
  it('reports a fresh install as unchanged', async () => {
    await install();
    expect(await runDiff(root, undefined, { catalog, io: io() })).toBe(0);
    expect(text()).toContain('Everything matches');
  });

  it('shows your edits as a diff against what was installed', async () => {
    await install();
    const review = '.claude/commands/review.md';
    write(review, `${readFileSync(join(root, review), 'utf8')}\nMy extra step\n`);
    await runDiff(root, undefined, { catalog, io: io() });
    expect(text()).toContain(`${review}: modified`);
    expect(text()).toContain('+My extra step');
  });

  it('shows the upcoming template change for an outdated file', async () => {
    await install();
    const updated = createCatalog(
      catalog.components.map((c) =>
        c.id !== 'command/review'
          ? c
          : { ...c, files: c.files.map((f) => ({ ...f, content: `${f.content}New line\n` })) },
      ),
    );
    await runDiff(root, undefined, { catalog: updated, io: io() });
    expect(text()).toContain('outdated');
    expect(text()).toContain('+New line');
  });

  it('restricts to one path and rejects unknown ones', async () => {
    await install();
    expect(await runDiff(root, 'nope.txt', { catalog, io: io() })).toBe(1);
    expect(err.join('\n')).toContain('not managed');
    expect(await runDiff(root, '.claude/commands/review.md', { catalog, io: io() })).toBe(0);
    expect(text()).toContain('clean');
  });
});

describe('runDoctor summary', () => {
  const run = (json = false) =>
    runDoctor(root, {
      catalog,
      io: io(),
      formatter: plain,
      clonkVersion: '0.5.0',
      ...(json ? { json } : {}),
    });

  it('summarises a clean project and says there is nothing to do', async () => {
    await install();
    mkdirSync(join(root, '.git'));
    expect(await run()).toBe(0);
    expect(text()).toContain('0.5.0 (set up with 0.4.0)');
    expect(text()).toMatch(/preset\s+default/);
    expect(text()).not.toContain('profile');
    expect(text()).toMatch(/Next step\n\s+Nothing to do/);
  });

  it('counts modified files without calling them a problem', async () => {
    await install();
    write('.claude/commands/review.md', 'mine\n');
    expect(await run()).toBe(0);
    expect(text()).toContain('1 modified');
  });

  it('points at repair for a missing file and lists it', async () => {
    await install();
    rmSync(join(root, '.claude/commands/review.md'));
    expect(await run()).toBe(1);
    expect(text()).toMatch(
      /\[fail\]\s+\.claude\/commands\/review\.md\s+missing\s+Run `clonk repair`/,
    );
    expect(text()).toMatch(/Next step\n\s+Run `clonk repair`/);
  });

  it('has the documented JSON shape', async () => {
    await install();
    rmSync(join(root, '.claude/commands/review.md'));
    expect(await run(true)).toBe(1);
    const report = JSON.parse(text()) as Record<string, unknown>;
    expect(Object.keys(report).sort()).toEqual(
      ['checks', 'files', 'next', 'ok', 'project', 'toolchain', 'version'].sort(),
    );
    expect(report).toMatchObject({
      ok: false,
      version: '0.5.0',
      project: { setUpWith: '0.4.0', preset: 'default', stack: null, scm: 'github' },
      files: { counts: { missing: 1 }, problems: [{ health: 'missing' }] },
    });
    const check = (report['checks'] as Record<string, unknown>[])[0];
    expect(Object.keys(check ?? {}).sort()).toEqual(['detail', 'fix', 'id', 'level', 'title']);
  });

  it('reports a project without clonk or with a broken manifest', async () => {
    expect(await run(true)).toBe(1);
    expect(JSON.parse(text())).toMatchObject({ ok: false, project: null, files: null });
    expect(text()).toContain('clonk init');
    await install();
    write('.clonk/manifest.json', '{oops');
    out = [];
    expect(await run(true)).toBe(1);
    expect(JSON.parse(text())).toMatchObject({ ok: false, project: null });
    expect(text()).toContain('clonk repair');
  });
});

describe('doctor output', () => {
  it('uses no colour and ASCII marks with the plain formatter used outside a terminal', async () => {
    await install();
    await runDoctor(root, { catalog, io: io(), formatter: plain });
    // eslint-disable-next-line no-control-regex
    expect(text()).not.toMatch(/\u001b\[/);
    expect(text()).toContain('[ok]');
    expect(text()).not.toContain('✓');
  });

  it('draws sections with Unicode marks on a terminal', async () => {
    await install();
    const pretty = createFormatter({ color: false, width: 80, unicode: true });
    await runDoctor(root, { catalog, io: io(), formatter: pretty });
    for (const heading of ['Project', 'Files', 'Checks', 'Next step']) {
      expect(text()).toContain(heading);
    }
    expect(text()).toContain('✓');
  });
});

describe('runDoctor', () => {
  it('passes with only warnings on a fresh install outside git', async () => {
    await install();
    expect(await runDoctor(root, { catalog, io: io() })).toBe(0);
    expect(text()).toContain('not a git repository');
  });

  it('does not warn about the gitignore on a fresh install', async () => {
    await install();
    await runDoctor(root, { catalog, io: io() });
    expect(text()).toContain('secret files are git-ignored');
    expect(text()).not.toContain('.gitignore does not list');
  });

  it('warns when a sensitive pattern is missing from the gitignore', async () => {
    await install();
    write('.gitignore', '.env\n*.pem\n');
    await runDoctor(root, { catalog, io: io() });
    expect(text()).toContain('.gitignore does not list: *.key');
  });

  it('ignores comments and negations when checking the gitignore', async () => {
    await install();
    write('.gitignore', '.env\n*.pem\n# *.key\n!*.key\n\n');
    await runDoctor(root, { catalog, io: io() });
    expect(text()).toContain('.gitignore does not list: *.key');
  });

  it('accepts equivalent spellings of the sensitive patterns', async () => {
    await install();
    write('.gitignore', '  /.env  \n**/*.pem\n/*.key/\n');
    await runDoctor(root, { catalog, io: io() });
    expect(text()).toContain('secret files are git-ignored');
  });

  it('does not treat your edits as a problem', async () => {
    await install();
    write('.claude/commands/review.md', 'mine\n');
    expect(await runDoctor(root, { catalog, io: io() })).toBe(0);
  });

  it('fails on a missing file, damaged JSON and a damaged manifest', async () => {
    await install();
    rmSync(join(root, '.claude/commands/review.md'));
    expect(await runDoctor(root, { catalog, io: io() })).toBe(1);
    expect(text()).toContain('review.md is missing');

    out = [];
    write('.claude/settings.json', '{broken');
    await runDoctor(root, { catalog, io: io() });
    expect(text()).toContain('not valid JSON');

    out = [];
    write('.clonk/manifest.json', '{oops');
    expect(await runDoctor(root, { catalog, io: io() })).toBe(1);
    expect(text()).toContain('manifest.previous.json');
  });

  it('warns about an overlong CLAUDE.md', async () => {
    await install();
    const file = join(root, 'CLAUDE.md');
    writeFileSync(file, `${readFileSync(file, 'utf8')}${'line\n'.repeat(250)}`);
    await runDoctor(root, { catalog, io: io() });
    expect(text()).toMatch(/CLAUDE\.md has \d+ lines/);
  });

  it('emits machine-readable output', async () => {
    await install();
    rmSync(join(root, '.claude/commands/review.md'));
    expect(await runDoctor(root, { json: true, catalog, io: io() })).toBe(1);
    const parsed = JSON.parse(text()) as { ok: boolean; checks: { level: string }[] };
    expect(parsed.ok).toBe(false);
    expect(parsed.checks.some((c) => c.level === 'fail')).toBe(true);
  });
});
