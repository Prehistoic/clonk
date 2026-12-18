import { existsSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { runDoctor } from '../src/commands/doctor.js';
import { runUserInit, userRoot } from '../src/commands/user.js';
import { loadCatalog, type Catalog } from '../src/core/catalog.js';
import type { Exec } from '../src/core/toolchain.js';
import { CANCEL } from '../src/ui/prompter.js';
import { FakePrompter } from './helpers/fake-prompter.js';

let root: string;
let catalog: Catalog;
beforeEach(async () => {
  root = mkdtempSync(join(tmpdir(), 'clonk-user-'));
  catalog = await loadCatalog();
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

const ALL = [
  'user/attribution',
  'user/permissions',
  'user/preferences',
  'user/privacy',
  'user/rtk',
  'user/statusline',
  'user/voice',
];
const run = (prompter: FakePrompter) =>
  runUserInit({ root, prompter, clonkVersion: '0.7.0', catalog });
const read = (p: string) => readFileSync(join(root, p), 'utf8');

describe('userRoot', () => {
  it('uses CLAUDE_CONFIG_DIR when set, else ~/.claude', () => {
    expect(userRoot({ CLAUDE_CONFIG_DIR: '/custom' }, '/home/me')).toBe('/custom');
    expect(userRoot({}, '/home/me')).toBe('/home/me/.claude');
    expect(userRoot({ CLAUDE_CONFIG_DIR: '' }, '/home/me')).toBe('/home/me/.claude');
  });
});

describe('clonk user init', () => {
  it('sets up a folder that does not exist yet', async () => {
    root = join(root, 'not-created-yet');
    expect(await run(new FakePrompter([ALL, 'relaxed', true]))).toBe(0);
    expect(existsSync(join(root, 'settings.json'))).toBe(true);
  });

  it('installs settings, preferences and the status line into an empty folder', async () => {
    const prompter = new FakePrompter([ALL, 'strict', true]);
    expect(await run(prompter)).toBe(0);
    expect(prompter.remaining).toBe(0);

    const settings = JSON.parse(read('settings.json')) as {
      permissions: { deny: string[] };
      statusLine: { command: string };
    };
    expect(settings.permissions.deny).toContain('Read(~/.ssh/**)');
    expect(settings.statusLine.command).toBe('~/.claude/statusline.sh');
    expect(read('CLAUDE.md').startsWith('<!-- clonk:begin')).toBe(true);
    expect(read('CLAUDE.md')).toContain('Conventional Commits');
    expect(statSync(join(root, 'statusline.sh')).mode & 0o111).not.toBe(0);
  });

  it('keeps existing settings and your own CLAUDE.md text', async () => {
    writeFileSync(
      join(root, 'settings.json'),
      JSON.stringify({ model: 'opus', permissions: { allow: ['Bash(make *)'] } }),
    );
    writeFileSync(join(root, 'CLAUDE.md'), 'My own notes\n');
    expect(await run(new FakePrompter([ALL, 'strict', true]))).toBe(0);
    const settings = JSON.parse(read('settings.json')) as {
      model: string;
      permissions: { allow: string[]; deny: string[] };
    };
    expect(settings.model).toBe('opus');
    expect(settings.permissions.allow).toContain('Bash(make *)');
    expect(settings.permissions.deny).toContain('Read(~/.ssh/**)');
    expect(read('CLAUDE.md')).toContain('My own notes');
  });

  it('leaves a differing statusline.sh alone when asked to keep it', async () => {
    writeFileSync(join(root, 'statusline.sh'), '#!/bin/sh\necho mine\n');
    expect(await run(new FakePrompter([ALL, 'strict', 'keep', true]))).toBe(0);
    expect(read('statusline.sh')).toContain('echo mine');
  });

  it('offers every user component but does not preselect rtk', async () => {
    let offered: string[] = [];
    let initial: string[] = [];
    const prompter = new FakePrompter([
      (o: { groups: Record<string, { value: string }[]>; initial: string[] }) => {
        offered = Object.values(o.groups).flatMap((g) => g.map((c) => c.value));
        initial = o.initial;
        return CANCEL;
      },
    ]);
    expect(await run(prompter)).toBe(130);
    expect(offered.sort()).toEqual(ALL);
    expect(initial.sort()).toEqual(ALL.filter((id) => id !== 'user/rtk'));
  });

  it('installs only what was picked', async () => {
    expect(await run(new FakePrompter([['user/preferences'], true]))).toBe(0);
    expect(existsSync(join(root, 'settings.json'))).toBe(false);
    expect(existsSync(join(root, 'CLAUDE.md'))).toBe(true);
  });

  it('writes nothing when cancelled or declined', async () => {
    expect(await run(new FakePrompter([CANCEL]))).toBe(130);
    expect(await run(new FakePrompter([ALL, 'strict', false]))).toBe(130);
    expect(existsSync(join(root, 'settings.json'))).toBe(false);
    expect(existsSync(join(root, '.clonk'))).toBe(false);
  });

  it('refuses to run twice', async () => {
    await run(new FakePrompter([ALL, 'strict', true]));
    const again = new FakePrompter([]);
    expect(await run(again)).toBe(1);
    expect(again.shown('error').join()).toContain('already set up');
  });

  it('is checked by doctor without project-only warnings', async () => {
    await run(new FakePrompter([ALL, 'strict', true]));
    const out: string[] = [];
    const io = { out: (t: string) => out.push(t), err: (t: string) => out.push(t) };
    // Every command a component needs (such as rtk) counts as installed, so the result does not
    // depend on what the machine running the test has on its PATH.
    const exec: Exec = () => Promise.resolve({ code: 0, output: '' });
    expect(await runDoctor(root, { catalog, io, scope: 'user', exec })).toBe(0);
    const text = out.join('\n');
    expect(text).not.toContain('git repository');
    expect(text).not.toContain('.gitignore');
    expect(text).toContain('All good');
  });

  it('does not offer user components in the project picker', async () => {
    const { runInit } = await import('../src/commands/init.js');
    const project = mkdtempSync(join(tmpdir(), 'clonk-proj-'));
    let offered: string[] = [];
    const prompter = new FakePrompter([
      'custom',
      (o: { choices: { value: string }[] }) => {
        offered = o.choices.map((c) => c.value);
        return o.choices.map((c) => c.value);
      },
      (o: { choices: { value: string }[] }) => {
        offered.push(...o.choices.map((c) => c.value));
        return CANCEL;
      },
    ]);
    await runInit({ projectRoot: project, prompter, clonkVersion: '0.7.0', catalog });
    rmSync(project, { recursive: true, force: true });
    expect(offered.length).toBeGreaterThan(0);
    expect(offered.some((id) => id.startsWith('user/'))).toBe(false);
  });
});
