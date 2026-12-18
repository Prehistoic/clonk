import { spawnSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';
import { SHELLS, renderCompletion } from '../src/commands/completion.js';
import { buildProgram } from '../src/program.js';

const program = buildProgram();
const ids = ['command/review', 'core/claude-md'];
const topLevel = program.commands.map((c) => c.name());

describe('shell completion', () => {
  it.each(SHELLS)('%s offers every top-level command', (shell) => {
    const script = renderCompletion(shell, program, ids);
    for (const name of topLevel) expect(script, name).toContain(name);
  });

  it.each(SHELLS)('%s offers the user subcommands and component ids', (shell) => {
    const script = renderCompletion(shell, program, ids);
    for (const sub of ['init', 'doctor', 'upgrade']) expect(script).toContain(sub);
    expect(script).toContain('command/review');
  });

  it('offers doctor with --stack and no longer offers status or tools', () => {
    expect(topLevel).toContain('doctor');
    expect(topLevel).not.toContain('status');
    expect(topLevel).not.toContain('tools');
    expect(renderCompletion('bash', program, ids)).toContain('--stack');
  });

  it.each(SHELLS)('%s does not offer the removed commands', (shell) => {
    const script = renderCompletion(shell, program, ids);
    expect(script).not.toMatch(/\bprofile\b/);
    expect(script).not.toMatch(/\bdiff\b/);
    expect(script).not.toMatch(/\bstatus\b/);
    expect(script).not.toMatch(/\btools\b/);
    expect(script).toMatch(/\bdoctor\b/);
  });

  it('offers real options, such as --dry-run for upgrade', () => {
    expect(renderCompletion('bash', program, ids)).toContain('--dry-run');
  });

  it('bash and zsh scripts are syntactically valid when the shell is installed', () => {
    for (const [shell, args] of [
      ['bash', ['-n']],
      ['zsh', ['-n']],
    ] as const) {
      const result = spawnSync(shell, [...args], {
        input: renderCompletion(shell, program, ids),
        encoding: 'utf8',
      });
      if (result.error !== undefined) continue;
      expect(result.status, `${shell}: ${result.stderr}`).toBe(0);
    }
  });
});
