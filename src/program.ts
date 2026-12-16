import { Command } from 'commander';
import { getVersion } from './version.js';

/** Builds the command tree. Kept separate from cli.ts so tests can drive it without a process. */
export function buildProgram(): Command {
  return new Command()
    .name('clonk')
    .description('Scaffold and manage a complete Claude Code workflow for your projects')
    .version(getVersion(), '-v, --version', 'print the clonk version');
}
