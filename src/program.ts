import { realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { Command } from 'commander';
import { loadCatalog } from './core/catalog.js';
import { homedir } from 'node:os';
import {
  SHELLS,
  type Shell,
  foreignCompletions,
  installCompletion,
  planInstall,
  renderCompletion,
} from './commands/completion.js';
import { runDoctor } from './commands/doctor.js';
import { runReport } from './commands/report.js';
import { runBackup, runRepair, runRestore } from './commands/maintenance.js';
import { runInfo } from './commands/info.js';
import { runAdd } from './commands/add.js';
import { runInit } from './commands/init.js';
import { runRemove } from './commands/remove.js';
import { createClackPrompter } from './ui/clack-prompter.js';
import { runUserInit, runUserPermissions, userRoot } from './commands/user.js';
import { runUpgrade } from './commands/upgrade.js';
import { runUpdate } from './commands/update.js';
import { getVersion } from './version.js';

/** Builds the command tree. Kept separate from cli.ts so tests can drive it without a process. */
export function buildProgram(): Command {
  const program = new Command()
    .name('clonk')
    .description('Scaffold and manage a complete Claude Code workflow for your projects')
    .version(getVersion(), '-v, --version', 'print the clonk version')
    .helpCommand(false);

  program
    .command('init')
    .description('set up Claude Code in this project')
    .helpGroup('Your project:')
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

  program
    .command('add [component...]')
    .description('add components to this project (asks which when none is given)')
    .helpGroup('Your project:')
    .action(async (components: string[]) => {
      if (!needTerminal('add', 'Run it directly in a terminal.')) return;
      process.exitCode = await runAdd({
        projectRoot: process.cwd(),
        prompter: createClackPrompter(),
        clonkVersion: getVersion(),
        ids: components,
        width: process.stdout.columns,
      });
    });

  program
    .command('remove [component...]')
    .description('remove components, or everything with --all; your edits and the backups stay')
    .helpGroup('Your project:')
    .option('--all', 'remove everything clonk installed')
    .option('--force', 'remove a component even when another installed one needs it')
    .action(async (components: string[], options: { all?: boolean; force?: boolean }) => {
      if (!needTerminal('remove', 'Run it directly in a terminal.')) return;
      process.exitCode = await runRemove({
        projectRoot: process.cwd(),
        prompter: createClackPrompter(),
        clonkVersion: getVersion(),
        ids: components,
        all: options.all === true,
        force: options.force === true,
      });
    });

  program
    .command('doctor')
    .description('check the setup, its files and the toolchain, and say what to do next')
    .helpGroup('Your project:')
    .option('--json', 'print the result as JSON')
    .option('--stack <name>', 'python, typescript, go or rust (default: this project)')
    .action(async (options: { json?: boolean; stack?: string }) => {
      process.exitCode = await runDoctor(process.cwd(), {
        json: options.json === true,
        clonkVersion: getVersion(),
        ...(options.stack === undefined ? {} : { stack: options.stack }),
      });
    });

  program
    .command('info [component]')
    .description('show what a component does, when to use it and what it changes')
    .helpGroup('Your project:')
    .action(async (component: string | undefined) => {
      process.exitCode = await runInfo(component);
    });

  program
    .command('upgrade')
    .description('bring installed files up to date with the current templates')
    .helpGroup('Your project:')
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
    .command('report')
    .description('summarise the local log of Claude tool use')
    .helpGroup('Your project:')
    .action(async () => {
      process.exitCode = await runReport({ projectRoot: process.cwd() });
    });

  program
    .command('backup')
    .description('snapshot everything clonk tracks into .clonk/backups')
    .helpGroup('Backups and repair:')
    .action(async () => {
      process.exitCode = await runBackup({
        projectRoot: process.cwd(),
        clonkVersion: getVersion(),
      });
    });

  program
    .command('restore [id]')
    .description('go back to an earlier backup')
    .helpGroup('Backups and repair:')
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
    .description('rebuild lost install records and restore tracked files that were deleted')
    .helpGroup('Backups and repair:')
    .option('--dry-run', 'show what would be rebuilt or restored')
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

  const user = program
    .command('user')
    .description('manage your user-level Claude Code setup (~/.claude)')
    .helpGroup('This machine:');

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
    .command('permissions [level]')
    .description('show the permission level, or switch it (relaxed or strict)')
    .action(async (level: string | undefined) => {
      if (!needTerminal('user permissions', 'Run it directly in a terminal.')) return;
      process.exitCode = await runUserPermissions({
        root: userRoot(),
        prompter: createClackPrompter(),
        clonkVersion: getVersion(),
        width: process.stdout.columns,
        ...(level === undefined ? {} : { level }),
      });
    });

  user
    .command('doctor')
    .description('check the user-level setup')
    .option('--json', 'print the result as JSON')
    .action(async (options: { json?: boolean }) => {
      process.exitCode = await runDoctor(userRoot(), {
        json: options.json === true,
        clonkVersion: getVersion(),
        scope: 'user',
      });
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

  program
    .command('update')
    .description('update clonk to the latest release')
    .helpGroup('This machine:')
    .option('--check', 'only report whether a newer release exists')
    .action(async (options: { check?: boolean }) => {
      process.exitCode = await runUpdate({
        currentVersion: getVersion(),
        scriptPath: realpathSync(fileURLToPath(import.meta.url)),
        checkOnly: options.check === true,
      });
    });

  program
    .command('completion <shell>')
    .description(`print a shell completion script (${SHELLS.join(', ')}), or install it once`)
    .option('--install', 'save the script and make new shells load it (prints what it changed)')
    .option('--dry-run', 'with --install, show what would change without changing anything')
    .helpGroup('This machine:')
    .action(async (shell: string, options: { install?: boolean; dryRun?: boolean }) => {
      if (!(SHELLS as readonly string[]).includes(shell)) {
        process.stderr.write(
          `clonk: unknown shell '${shell}'. Use one of: ${SHELLS.join(', ')}.\n`,
        );
        process.exitCode = 1;
        return;
      }
      if (options.dryRun === true && options.install !== true) {
        process.stderr.write('clonk: --dry-run only applies together with --install.\n');
        process.exitCode = 1;
        return;
      }
      const ids = (await loadCatalog()).components.map((c) => c.id);
      const script = renderCompletion(shell as Shell, program, ids);
      if (options.install !== true) {
        process.stdout.write(script);
        return;
      }
      const lines = installCompletion(
        planInstall(shell as Shell, homedir(), process.env),
        script,
        options.dryRun === true,
      );
      for (const file of foreignCompletions(shell as Shell, homedir(), process.env)) {
        lines.push(
          `${file} is another completion for clonk, not written by clonk. Remove it if Tab misbehaves: rm ${file}`,
        );
      }
      process.stdout.write(
        `${lines.join('\n')}\nOpen a new shell to use it; re-run this after \`clonk update\`.\n`,
      );
    });

  const needTerminal = (name: string, hint: string): boolean => {
    if (process.stdin.isTTY && process.stdout.isTTY) return true;
    process.stderr.write(`clonk: \`clonk ${name}\` is interactive and needs a terminal. ${hint}\n`);
    process.exitCode = 1;
    return false;
  };

  return program;
}
