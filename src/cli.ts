#!/usr/bin/env node
import { isForeignCompletionRequest } from './commands/completion.js';
import { buildProgram } from './program.js';
import { checkForUpdate, formatNotice } from './core/update-check.js';
import { getVersion } from './version.js';

// A stale Click/Typer-style completion file must get no help text back; see isForeignCompletionRequest.
if (isForeignCompletionRequest(process.env)) process.exit(0);

// Start the lookup first so it runs while the command does; it never rejects and has a short timeout.
// `clonk update` does its own lookup, so it skips this one.
const pending =
  process.argv[2] === 'update'
    ? Promise.resolve(null)
    : checkForUpdate({ currentVersion: getVersion(), stdoutIsTTY: process.stdout.isTTY === true });

await buildProgram().parseAsync(process.argv);

const update = await pending;
if (update !== null) process.stderr.write(formatNotice(update));
