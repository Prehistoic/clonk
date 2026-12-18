import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { type Catalog, loadCatalog } from '../src/core/catalog.js';
import { applyInstall, planInstall } from '../src/core/install.js';
import { loadManifest } from '../src/core/manifest.js';
import { runAdd } from '../src/commands/add.js';
import { FakePrompter } from './helpers/fake-prompter.js';

let root: string;
let catalog: Catalog;
const base = () => ({ projectRoot: root, clonkVersion: '1.1.0', catalog });
const SECURITY = '.claude/rules/security.md';

beforeEach(async () => {
  root = mkdtempSync(join(tmpdir(), 'clonk-add-'));
  catalog = await loadCatalog();
  const minimal = catalog.components.filter((c) => c.presets.includes('minimal'));
  await applyInstall(root, await planInstall(root, minimal), {
    clonkVersion: '1.0.0',
    config: { schemaVersion: 1, preset: 'minimal', scm: 'github', stack: null, gitFlow: 'main' },
  });
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

describe('clonk add', () => {
  it('shows the review, asks, then writes and records the component', async () => {
    const prompter = new FakePrompter([true]);
    expect(await runAdd({ ...base(), ids: ['rule/security'], prompter })).toBe(0);
    expect(prompter.shown('note')[0]).toContain(SECURITY);
    expect(prompter.shown('note')[0]).toContain('create');
    expect(existsSync(join(root, SECURITY))).toBe(true);
    const loaded = await loadManifest(root);
    expect(loaded.status === 'ok' && loaded.manifest.files[SECURITY]).toBeTruthy();
    expect(prompter.remaining).toBe(0);
  });

  it('writes nothing when declined', async () => {
    const prompter = new FakePrompter([false]);
    expect(await runAdd({ ...base(), ids: ['rule/security'], prompter })).toBe(130);
    expect(existsSync(join(root, SECURITY))).toBe(false);
  });

  it('offers a dependency, and cancels when it is declined', async () => {
    const declined = new FakePrompter([false]);
    expect(await runAdd({ ...base(), ids: ['stack/go'], prompter: declined })).toBe(130);
    expect(declined.asked[0]).toContain('hook/run-tool');
    expect(existsSync(join(root, '.claude/hooks/run-tool.sh'))).toBe(false);

    const accepted = new FakePrompter([true, true]);
    expect(await runAdd({ ...base(), ids: ['stack/go'], prompter: accepted })).toBe(0);
    expect(existsSync(join(root, '.claude/hooks/run-tool.sh'))).toBe(true);
    const config = JSON.parse(readFileSync(join(root, '.clonk/config.json'), 'utf8')) as {
      stack: string;
    };
    expect(config.stack).toBe('go');
  });

  it('asks which components when none is given, grouped by kind, without installed ones', async () => {
    const prompter = new FakePrompter([
      (o: { groups: Record<string, { value: string }[]> }) => {
        const all = Object.values(o.groups)
          .flat()
          .map((c) => c.value);
        expect(Object.keys(o.groups)).toContain('rule');
        expect(all).toContain('rule/security');
        expect(all).not.toContain('command/review');
        expect(all).not.toContain('rule/gitflow');
        return ['rule/security'];
      },
      true,
    ]);
    expect(await runAdd({ ...base(), prompter })).toBe(0);
    expect(existsSync(join(root, SECURITY))).toBe(true);
  });

  it('does nothing when no component is chosen', async () => {
    const prompter = new FakePrompter([[]]);
    expect(await runAdd({ ...base(), prompter })).toBe(0);
  });

  it('refuses exclusive and flow-conflicting components with an explanation', async () => {
    const flow = new FakePrompter([]);
    expect(await runAdd({ ...base(), ids: ['rule/gitflow'], prompter: flow })).toBe(1);
    expect(flow.shown('error')[0]).toContain("uses 'main'");

    await runAdd({ ...base(), ids: ['repo-file/renovate'], prompter: new FakePrompter([true]) });
    const clash = new FakePrompter([]);
    expect(await runAdd({ ...base(), ids: ['repo-file/renovate-release'], prompter: clash })).toBe(
      1,
    );
    expect(clash.shown('error')[0]).toContain('renovate');
  });

  it('asks before replacing a file that exists with other content', async () => {
    const { mkdirSync } = await import('node:fs');
    mkdirSync(join(root, '.claude/rules'), { recursive: true });
    writeFileSync(join(root, SECURITY), 'mine\n');
    const prompter = new FakePrompter(['keep', true]);
    expect(await runAdd({ ...base(), ids: ['rule/security'], prompter })).toBe(0);
    expect(readFileSync(join(root, SECURITY), 'utf8')).toBe('mine\n');
    expect(prompter.shown('warn')[0]).toContain('Left untouched');
  });

  it('says so when it is already installed', async () => {
    const prompter = new FakePrompter([]);
    expect(await runAdd({ ...base(), ids: ['command/review'], prompter })).toBe(0);
    expect(prompter.shown('info')[0]).toContain('Already installed');
  });

  it('needs an initialised project', async () => {
    const empty = mkdtempSync(join(tmpdir(), 'clonk-empty-'));
    try {
      const prompter = new FakePrompter([]);
      expect(
        await runAdd({ ...base(), projectRoot: empty, ids: ['rule/security'], prompter }),
      ).toBe(1);
    } finally {
      rmSync(empty, { recursive: true, force: true });
    }
  });
});
