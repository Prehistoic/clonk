import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  SHELLS,
  foreignCompletions,
  installCompletion,
  isForeignCompletionRequest,
  planInstall,
  renderCompletion,
} from '../src/commands/completion.js';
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

const have = (shell: string): boolean => spawnSync(shell, ['--version']).error === undefined;

const files: string[] = [];
afterEach(() => {
  for (const f of files.splice(0)) rmSync(f, { recursive: true, force: true });
});
function scriptFile(shell: 'bash' | 'zsh'): string {
  const dir = mkdtempSync(join(tmpdir(), 'clonk-script-'));
  files.push(dir);
  const file = join(dir, `completion.${shell}`);
  writeFileSync(file, renderCompletion(shell, program, ids));
  return file;
}

describe('completion scripts register themselves', () => {
  it('bash falls back to file completion', () => {
    expect(renderCompletion('bash', program, ids)).toContain('complete -o default -F _clonk clonk');
  });

  it('zsh loads compinit when needed and works both sourced and autoloaded', () => {
    const script = renderCompletion('zsh', program, ids);
    expect(script).toContain('compinit');
    expect(script).toContain('funcstack');
    expect(script).toContain('*) _files ;;');
  });

  it.skipIf(!have('bash'))('a sourced bash script registers the completion', () => {
    const file = scriptFile('bash');
    const r = spawnSync(
      'bash',
      ['--norc', '--noprofile', '-c', `source ${file}; complete -p clonk`],
      {
        encoding: 'utf8',
      },
    );
    expect(r.stdout).toMatch(/-F _clonk clonk/);
  });

  it.skipIf(!have('zsh'))('a sourced zsh script registers without a prior compinit', () => {
    const file = scriptFile('zsh');
    const r = spawnSync('zsh', ['-f', '-c', `source ${file}; print -r -- $_comps[clonk]`], {
      encoding: 'utf8',
    });
    expect(r.stdout.trim()).toBe('_clonk');
  });
});

describe('completion --install', () => {
  const dirs: string[] = [];
  const tmp = (): string => {
    const d = mkdtempSync(join(tmpdir(), 'clonk-completion-'));
    dirs.push(d);
    return d;
  };
  afterEach(() => {
    for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
  });

  it('finds a completion file for clonk that clonk did not write, and keeps its own', () => {
    const home = tmp();
    const dir = join(home, '.zfunc');
    mkdirSync(dir);
    const stale = join(dir, '_clonk');
    writeFileSync(stale, '#compdef clonk\neval $(env _CLONK_COMPLETE=complete_zsh clonk)\n');
    expect(foreignCompletions('zsh', home, {})).toEqual([stale]);
    writeFileSync(stale, renderCompletion('zsh', program, ids));
    expect(foreignCompletions('zsh', home, {})).toEqual([]);
    expect(foreignCompletions('fish', home, {})).toEqual([]);
  });

  it('answers a Click or Typer style completion request with nothing to run', () => {
    expect(isForeignCompletionRequest({ _CLONK_COMPLETE: 'complete_zsh' })).toBe(true);
    expect(isForeignCompletionRequest({})).toBe(false);
  });

  it('plans a file plus an rc block for bash and zsh, honouring XDG_DATA_HOME and ZDOTDIR', () => {
    const bash = planInstall('bash', '/h', {});
    expect(bash.scriptPath).toBe('/h/.local/share/clonk/completion.bash');
    expect(bash.rcPath).toBe('/h/.bashrc');
    const zsh = planInstall('zsh', '/h', { XDG_DATA_HOME: '/d', ZDOTDIR: '/z' });
    expect(zsh.scriptPath).toBe('/d/clonk/completion.zsh');
    expect(zsh.rcPath).toBe('/z/.zshrc');
  });

  it('plans only the autoloaded file for fish', () => {
    const fish = planInstall('fish', '/h', {});
    expect(fish.scriptPath).toBe('/h/.config/fish/completions/clonk.fish');
    expect(fish.rcPath).toBeUndefined();
  });

  it('writes the script and appends one block, keeping the rest of the rc file', () => {
    const home = tmp();
    writeFileSync(join(home, '.bashrc'), 'export A=1');
    const plan = planInstall('bash', home, {});
    installCompletion(plan, 'SCRIPT', false);
    expect(readFileSync(plan.scriptPath, 'utf8')).toBe('SCRIPT');
    const rc = readFileSync(join(home, '.bashrc'), 'utf8');
    expect(rc.startsWith('export A=1\n\n# >>> clonk completion >>>')).toBe(true);
  });

  it('is idempotent and refreshes a changed script', () => {
    const home = tmp();
    const plan = planInstall('zsh', home, {});
    installCompletion(plan, 'ONE', false);
    const rc = readFileSync(join(home, '.zshrc'), 'utf8');
    const again = installCompletion(plan, 'ONE', false);
    expect(again.join('\n')).toContain('already up to date');
    expect(readFileSync(join(home, '.zshrc'), 'utf8')).toBe(rc);
    installCompletion(plan, 'TWO', false);
    expect(readFileSync(plan.scriptPath, 'utf8')).toBe('TWO');
    expect(readFileSync(join(home, '.zshrc'), 'utf8')).toBe(rc);
  });

  it('replaces a stale block instead of adding a second one', () => {
    const home = tmp();
    const stale = '# >>> clonk completion >>>\nold\n# <<< clonk completion <<<\n';
    writeFileSync(join(home, '.bashrc'), `before\n${stale}after\n`);
    installCompletion(planInstall('bash', home, {}), 'S', false);
    const rc = readFileSync(join(home, '.bashrc'), 'utf8');
    expect(rc.match(/>>> clonk completion/g)).toHaveLength(1);
    expect(rc).not.toContain('old');
    expect(rc).toContain('before\n');
    expect(rc).toContain('after\n');
  });

  it('changes nothing on --dry-run but reports what it would do', () => {
    const home = tmp();
    const plan = planInstall('bash', home, {});
    const lines = installCompletion(plan, 'S', true).join('\n');
    expect(lines).toContain('would write');
    expect(lines).toContain('would add');
    expect(existsSync(plan.scriptPath)).toBe(false);
    expect(existsSync(join(home, '.bashrc'))).toBe(false);
  });

  it.skipIf(!have('bash'))('a new bash shell loads the installed completion', () => {
    const home = tmp();
    installCompletion(planInstall('bash', home, {}), renderCompletion('bash', program, ids), false);
    const r = spawnSync(
      'bash',
      ['--noprofile', '--rcfile', join(home, '.bashrc'), '-ic', 'complete -p clonk'],
      {
        encoding: 'utf8',
      },
    );
    expect(r.stdout).toMatch(/-F _clonk clonk/);
  });

  it.skipIf(!have('zsh'))('a new zsh shell loads the installed completion', () => {
    const home = tmp();
    installCompletion(planInstall('zsh', home, {}), renderCompletion('zsh', program, ids), false);
    const r = spawnSync('zsh', ['-ic', 'print -r -- $_comps[clonk]'], {
      env: { ...process.env, ZDOTDIR: home, HOME: home },
      encoding: 'utf8',
    });
    expect(r.stdout.trim()).toBe('_clonk');
  });
});
