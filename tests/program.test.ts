import { describe, expect, it } from 'vitest';
import { buildProgram } from '../src/program.js';
import { getVersion } from '../src/version.js';

describe('program', () => {
  it('is named clonk', () => {
    expect(buildProgram().name()).toBe('clonk');
  });

  it('lists the commands in groups, most used first, related ones together', () => {
    const help = buildProgram().helpInformation();
    const names = (from: string, to: string) =>
      help
        .slice(help.indexOf(from), to === '' ? undefined : help.indexOf(to))
        .split('\n')
        .filter((l) => /^ {2}\w/.test(l))
        .map((l) => l.trim().split(/\s+/)[0]);
    expect(names('Your project:', 'Backups and repair:')).toEqual([
      'init',
      'doctor',
      'info',
      'upgrade',
      'report',
    ]);
    expect(names('Backups and repair:', 'This machine:')).toEqual([
      'backup',
      'restore',
      'repair',
      'delete',
    ]);
    expect(names('This machine:', '')).toEqual(['user', 'update', 'completion']);
  });

  it('has no help command, only --help', () => {
    expect(buildProgram().commands.map((c) => c.name())).not.toContain('help');
  });

  it('no longer has the removed commands', () => {
    const top = buildProgram().commands.map((c) => c.name());
    for (const name of ['profile', 'diff']) expect(top).not.toContain(name);
    const user = buildProgram().commands.find((c) => c.name() === 'user');
    expect(user?.commands.map((c) => c.name())).not.toContain('diff');
  });

  it('does not list the removed commands in --help', () => {
    const lines = (help: string) => help.split('\n').map((l) => l.trim().split(/\s+/)[0]);
    const program = buildProgram();
    expect(lines(program.helpInformation())).not.toContain('profile');
    expect(lines(program.helpInformation())).not.toContain('diff');
    const user = program.commands.find((c) => c.name() === 'user');
    expect(lines(user?.helpInformation() ?? '')).not.toContain('diff');
  });

  it('reports the package version', () => {
    expect(buildProgram().version()).toBe(getVersion());
    expect(getVersion()).toMatch(/^\d+\.\d+\.\d+/);
  });
});
