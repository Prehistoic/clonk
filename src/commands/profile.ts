import {
  PROFILES,
  PROFILE_SUMMARIES,
  type Profile,
  loadProjectConfig,
  saveProjectConfig,
} from '../core/config.js';
import { type CommandIO, NOT_INITIALISED, defaultIO } from './io.js';

/**
 * `clonk profile` shows the active profile; `clonk profile set <name>` changes it. Hooks read the
 * profile when they run, so changing it takes effect immediately and rewrites no other file.
 */
export async function runProfile(options: {
  projectRoot: string;
  action?: string;
  name?: string;
  io?: CommandIO;
}): Promise<number> {
  const io = options.io ?? defaultIO;
  const loaded = await loadProjectConfig(options.projectRoot);
  if (loaded.status === 'missing') {
    io.err(NOT_INITIALISED);
    return 1;
  }
  if (loaded.status === 'corrupt') {
    io.err(`clonk: .clonk/config.json is damaged: ${loaded.reason}. Run \`clonk repair\`.`);
    return 1;
  }
  const config = loaded.config;

  if (options.action === undefined) {
    io.out(
      [
        `Active profile: ${config.profile}`,
        '',
        ...PROFILES.map(
          (p) => `${p === config.profile ? '*' : ' '} ${p.padEnd(8)} ${PROFILE_SUMMARIES[p]}`,
        ),
        '',
        'Change it with `clonk profile set <name>`.',
      ].join('\n'),
    );
    return 0;
  }
  if (options.action !== 'set') {
    io.err(
      `clonk: unknown action '${options.action}'. Use \`clonk profile\` or \`clonk profile set <name>\`.`,
    );
    return 1;
  }
  const name = options.name;
  if (name === undefined || !(PROFILES as readonly string[]).includes(name)) {
    io.err(`clonk: choose a profile: ${PROFILES.join(', ')}.`);
    return 1;
  }
  if (name === config.profile) {
    io.out(`Already using the ${name} profile.`);
    return 0;
  }
  await saveProjectConfig(options.projectRoot, { ...config, profile: name as Profile });
  io.out(
    `Profile changed from ${config.profile} to ${name}: ${PROFILE_SUMMARIES[name as Profile]}.`,
  );
  return 0;
}
