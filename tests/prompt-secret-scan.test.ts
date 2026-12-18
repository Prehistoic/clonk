import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { loadCatalog } from '../src/core/catalog.js';
import { applyInstall, planInstall } from '../src/core/install.js';

const hookDir = join(
  import.meta.dirname,
  '..',
  'templates/components/hook/prompt-secret-scan/files/.claude/hooks',
);
const scan = join(hookDir, 'prompt-secret-scan.sh');
const run = (stdin: string) =>
  spawnSync('bash', [scan], { input: stdin, encoding: 'utf8', env: { PATH: '/usr/bin:/bin' } });
const prompt = (text: string) =>
  JSON.stringify({ hook_event_name: 'UserPromptSubmit', session_id: 's', prompt: text });

const aws = 'AKIAIOSFODNN7EXAMPLE';
const gh = `ghp_${'a1B2c3D4e5'.repeat(4)}`;
const ant = `sk-ant-api03-${'x9Y8z7'.repeat(5)}`;
const slack = 'xoxb-1234567890-abcdefghij';
const pem = '-----BEGIN RSA PRIVATE KEY-----';

describe('prompt-secret-scan.sh', () => {
  it.each([
    ['AWS access key', `my key is ${aws} ok`, aws],
    ['GitHub token', `use ${gh}`, gh],
    ['Anthropic API key', `export K=${ant}`, ant],
    ['Slack token', `bot ${slack}`, slack],
    ['private key block', `${pem}\nMIIEowIBAAKCAQEA\n-----END RSA PRIVATE KEY-----`, 'MIIEowIB'],
    ['private key block', '-----BEGIN PRIVATE KEY-----\nabc', 'abc'],
    ['hard-coded credential', 'api_key = "abcdef0123456789ABCDEF"', 'abcdef0123456789ABCDEF'],
    ['hard-coded credential', `{"password": "Sup3rS3cretValue/+=_-xx"}`, 'Sup3rS3cretValue'],
    ['hard-coded credential', "TOKEN: 'abcdefghijklmnopqrstu'", 'abcdefghijklmnopqrstu'],
  ])('blocks %s', (rule, text, secret) => {
    const result = run(prompt(text));
    expect(result.status).toBe(2);
    expect(result.stderr).toContain(rule);
    expect(result.stderr).not.toContain(secret);
    expect(result.stdout).toBe('');
  });

  it('sees a private key header in a multi-line prompt', () => {
    const input = `{"prompt":"look:\\n${pem}\\nabc\\n"}`;
    expect(run(input).status).toBe(2);
  });

  it('lists every rule that matched', () => {
    const result = run(prompt(`${aws} and ${gh}`));
    expect(result.status).toBe(2);
    expect(result.stderr).toContain('AWS access key, GitHub token');
  });

  it.each([
    'please refactor the parser',
    'the AKIA prefix marks AWS keys',
    'set password = "short"',
    'token = hello_world_from_a_variable',
    'ghp_tooshort',
    'sk-ant-',
    '-----BEGIN CERTIFICATE-----',
    'api_key = "has spaces in it so not a key"',
  ])('allows %j', (text) => {
    expect(run(prompt(text)).status).toBe(0);
  });

  it.each(['', 'not json', '{}', '{"prompt":""}', '{"prompt": 12}', '{"prompt":"unterminated'])(
    'fails open on malformed input %j',
    (input) => {
      const result = run(input);
      expect(result.status).toBe(0);
      expect(result.stderr).toBe('');
    },
  );

  it('does not leak the secret when the input is only part of a larger payload', () => {
    const result = run(`{"cwd":"/x","prompt":"${aws}","other":"y"}`);
    expect(result.status).toBe(2);
    expect(result.stderr).not.toContain(aws);
  });
});

describe('hook/prompt-secret-scan component', () => {
  let dir: string;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'clonk-scan-'));
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it('installs both scripts and merges idempotently next to the other hooks', async () => {
    const catalog = await loadCatalog();
    const components = [
      'hook/prompt-secret-scan',
      'hook/router',
      'hook/guard-sensitive',
      'core/permissions',
    ].flatMap((id) => catalog.get(id) ?? []);
    expect(components).toHaveLength(4);
    const options = {
      clonkVersion: '1.1.0',
      config: { schemaVersion: 1, preset: 'custom', scm: 'none', stack: null, gitFlow: 'main' },
    } as const;
    await applyInstall(dir, await planInstall(dir, components), options);
    const settingsPath = join(dir, '.claude', 'settings.json');
    const first = readFileSync(settingsPath, 'utf8');
    await applyInstall(dir, await planInstall(dir, components), options);
    expect(readFileSync(settingsPath, 'utf8')).toBe(first);

    const settings = JSON.parse(first) as {
      hooks: Record<string, { matcher?: string; hooks: { command: string }[] }[]>;
    };
    const prompts = settings.hooks['UserPromptSubmit']?.flatMap((e) =>
      e.hooks.map((h) => h.command),
    );
    expect(prompts).toEqual([
      '$CLAUDE_PROJECT_DIR/.claude/hooks/prompt-secret-scan.sh',
      '$CLAUDE_PROJECT_DIR/.claude/hooks/router.sh',
    ]);
    expect(settings.hooks['PreToolUse']).toHaveLength(1);
    for (const name of ['prompt-secret-scan.sh', '_secrets.sh']) {
      expect(spawnSync('bash', ['-n', join(dir, '.claude', 'hooks', name)]).status).toBe(0);
    }
  });

  it('passes shellcheck when available', () => {
    for (const name of ['prompt-secret-scan.sh', '_secrets.sh']) {
      const result = spawnSync('shellcheck', ['-x', join(hookDir, name)], { encoding: 'utf8' });
      if (result.error !== undefined) return;
      expect(result.status, result.stdout).toBe(0);
    }
  });
});
