import { realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { Command } from 'commander';
import { loadCatalog } from './core/catalog.js';
import { SHELLS, type Shell, renderCompletion } from './commands/completion.js';
import { runDiff } from './commands/diff.js';
import { runDoctor } from './commands/doctor.js';
import { runReport } from './commands/report.js';
import { runStatus } from './commands/status.js';
import { runBackup, runDelete, runRepair, runRestore } from './commands/maintenance.js';
import { runInfo } from './commands/info.js';
import { runInit } from './commands/init.js';
import { createClackPrompter } from './ui/clack-prompter.js';
import { runProfile } from './commands/profile.js';
import { runTools } from './commands/tools.js';
import { runUserInit, userRoot } from './commands/user.js';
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
    .command('profile [action] [name]')
    .description(
      'show the active profile, or change it with `profile set <minimal|standard|strict>`',
    )
    .action(async (action: string | undefined, name: string | undefined) => {
      process.exitCode = await runProfile({
        projectRoot: process.cwd(),
        ...(action === undefined ? {} : { action }),
        ...(name === undefined ? {} : { name }),
      });
    });

  program
    .command('report')
    .description('summarise the local log of Claude tool use')
    .action(async () => {
      process.exitCode = await runReport({ projectRoot: process.cwd() });
    });

  program
    .command('tools')
    .description(
      "check the stack's lint, test and security tools and show how to install missing ones",
    )
    .option('--stack <name>', 'python, typescript, go or rust (default: this project)')
    .action(async (options: { stack?: string }) => {
      process.exitCode = await runTools({
        projectRoot: process.cwd(),
        ...(options.stack === undefined ? {} : { stack: options.stack }),
      });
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
    .command('completion <shell>')
    .description(`print a shell completion script (${SHELLS.join(', ')})`)
    .action(async (shell: string) => {
      if (!(SHELLS as readonly string[]).includes(shell)) {
        process.stderr.write(
          `clonk: unknown shell '${shell}'. Use one of: ${SHELLS.join(', ')}.\n`,
        );
        process.exitCode = 1;
        return;
      }
      const ids = (await loadCatalog()).components.map((c) => c.id);
      process.stdout.write(renderCompletion(shell as Shell, program, ids));
    });

  const needTerminal = (name: string, hint: string): boolean => {
    if (process.stdin.isTTY && process.stdout.isTTY) return true;
    process.stderr.write(`clonk: \`clonk ${name}\` is interactive and needs a terminal. ${hint}\n`);
    process.exitCode = 1;
    return false;
  };

  program
    .command('backup')
    .description('snapshot everything clonk tracks into .clonk/backups')
    .action(async () => {
      process.exitCode = await runBackup({
        projectRoot: process.cwd(),
        clonkVersion: getVersion(),
      });
    });

  program
    .command('restore [id]')
    .description('go back to an earlier backup')
    .option('--list', 'list backups without restoring')
    .action(async (id: string | undefined, options: { list?: boolean }) => {
      const list = options.list === true;
      if (!list && !needTerminal('restore', 'Use --list to see backups without one.')) return;
      process.exitCode = await runRestore({
        projectRoot: process.cwd(),
        clonkVersion: getVersion(),
        list,
        ...(id === undefined ? {} : { id }),
        ...(list ? {} : { prompter: createClackPrompter() }),
      });
    });

  program
    .command('repair')
    .description('rebuild damaged or lost install records from what is on disk')
    .option('--dry-run', 'show what would be rebuilt')
    .action(async (options: { dryRun?: boolean }) => {
      const dryRun = options.dryRun === true;
      if (!dryRun && !needTerminal('repair', 'Use --dry-run to preview without one.')) return;
      process.exitCode = await runRepair({
        projectRoot: process.cwd(),
        clonkVersion: getVersion(),
        dryRun,
        ...(dryRun ? {} : { prompter: createClackPrompter() }),
      });
    });

  program
    .command('delete')
    .description('remove what clonk installed, keeping your changes and the backups')
    .action(async () => {
      if (!needTerminal('delete', 'Run it directly in a terminal.')) return;
      process.exitCode = await runDelete({
        projectRoot: process.cwd(),
        clonkVersion: getVersion(),
        prompter: createClackPrompter(),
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

  const user = program
    .command('user')
    .description('manage your user-level Claude Code setup (~/.claude)');

  user
    .command('init')
    .description('install user-level permissions, preferences and the status line')
    .action(async () => {
      if (!needTerminal('user init', 'Run it directly in a terminal.')) return;
      process.exitCode = await runUserInit({
        root: userRoot(),
        prompter: createClackPrompter(),
        clonkVersion: getVersion(),
        width: process.stdout.columns,
      });
    });

  user
    .command('doctor')
    .description('check the user-level setup')
    .option('--json', 'print the result as JSON')
    .action(async (options: { json?: boolean }) => {
      process.exitCode = await runDoctor(userRoot(), {
        json: options.json === true,
        scope: 'user',
      });
    });

  user
    .command('diff [path]')
    .description('show how user-level files differ from what clonk installed')
    .action(async (path: string | undefined) => {
      process.exitCode = await runDiff(userRoot(), path);
    });

  user
    .command('upgrade')
    .description('bring the user-level setup up to date')
    .option('--dry-run', 'show what would change without changing anything')
    .action(async (options: { dryRun?: boolean }) => {
      const dryRun = options.dryRun === true;
      if (!dryRun && !needTerminal('user upgrade', 'Use --dry-run to preview without one.')) return;
      process.exitCode = await runUpgrade({
        projectRoot: userRoot(),
        clonkVersion: getVersion(),
        dryRun,
        ...(dryRun ? {} : { prompter: createClackPrompter() }),
      });
    });

  user
    .command('backup')
    .description('snapshot the user-level files clonk manages')
    .action(async () => {
      process.exitCode = await runBackup({ projectRoot: userRoot(), clonkVersion: getVersion() });
    });

  user
    .command('restore [id]')
    .description('go back to an earlier user-level backup')
    .option('--list', 'list backups without restoring')
    .action(async (id: string | undefined, options: { list?: boolean }) => {
      const list = options.list === true;
      if (!list && !needTerminal('user restore', 'Use --list to see backups without one.')) return;
      process.exitCode = await runRestore({
        projectRoot: userRoot(),
        clonkVersion: getVersion(),
        list,
        ...(id === undefined ? {} : { id }),
        ...(list ? {} : { prompter: createClackPrompter() }),
      });
    });

  return program;
}
