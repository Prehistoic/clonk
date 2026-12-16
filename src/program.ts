import { realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { Command } from 'commander';
import { runDiff } from './commands/diff.js';
import { runDoctor } from './commands/doctor.js';
import { runStatus } from './commands/status.js';
import { runInfo } from './commands/info.js';
import { runInit } from './commands/init.js';
import { createClackPrompter } from './ui/clack-prompter.js';
import { runUpgrade } from './commands/upgrade.js';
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
    .command('doctor')
    .description('check that the clonk setup in this project is healthy')
    .option('--json', 'print the result as JSON')
    .action(async (options: { json?: boolean }) => {
      process.exitCode = await runDoctor(process.cwd(), { json: options.json === true });
    });

  program
    .command('status')
    .description('show the project setup and what to do next')
    .action(async () => {
      process.exitCode = await runStatus(process.cwd(), { clonkVersion: getVersion() });
    });

  program
    .command('diff [path]')
    .description('show how installed files differ from what clonk installed and from new templates')
    .action(async (path: string | undefined) => {
      process.exitCode = await runDiff(process.cwd(), path);
    });

  program
    .command('upgrade')
    .description('bring installed files up to date with the current templates')
    .option('--dry-run', 'show what would change without changing anything')
    .action(async (options: { dryRun?: boolean }) => {
      const dryRun = options.dryRun === true;
      if (!dryRun && (!process.stdin.isTTY || !process.stdout.isTTY)) {
        process.stderr.write(
          'clonk: `clonk upgrade` is interactive and needs a terminal. Use --dry-run to preview without one.\n',
        );
        process.exitCode = 1;
        return;
      }
      process.exitCode = await runUpgrade({
        projectRoot: process.cwd(),
        clonkVersion: getVersion(),
        dryRun,
        ...(dryRun ? {} : { prompter: createClackPrompter() }),
      });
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
