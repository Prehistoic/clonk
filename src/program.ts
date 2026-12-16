import { realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { Command } from 'commander';
import { runInfo } from './commands/info.js';
import { runInit } from './commands/init.js';
import { createClackPrompter } from './ui/clack-prompter.js';
import { runUpdate } from './commands/update.js';
import { getVersion } from './version.js';

/** Builds the command tree. Kept separate from cli.ts so tests can drive it without a process. */
export function buildProgram(): Command {
  const program = new Command()
    .name('clonk')
    .description('Scaffold and manage a complete Claude Code workflow for your projects')
    .version(getVersion(), '-v, --version', 'print the clonk version');

  program
    .command('update')
    .description('update clonk to the latest release')
    .option('--check', 'only report whether a newer release exists')
    .action(async (options: { check?: boolean }) => {
      process.exitCode = await runUpdate({
        currentVersion: getVersion(),
        scriptPath: realpathSync(fileURLToPath(import.meta.url)),
        checkOnly: options.check === true,
      });
    });

  program
    .command('info [component]')
    .description('show what a component does, when to use it and what it changes')
    .action(async (component: string | undefined) => {
      process.exitCode = await runInfo(component);
    });

  program
    .command('init')
    .description('set up Claude Code in this project')
    .action(async () => {
      if (!process.stdin.isTTY || !process.stdout.isTTY) {
        process.stderr.write(
          'clonk: `clonk init` is interactive and needs a terminal. Run it directly in a terminal, not through a pipe or script.\n',
        );
        process.exitCode = 1;
        return;
      }
      process.exitCode = await runInit({
        projectRoot: process.cwd(),
        prompter: createClackPrompter(),
        clonkVersion: getVersion(),
        width: process.stdout.columns,
      });
    });

  return program;
}
