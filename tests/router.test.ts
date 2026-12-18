import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { loadCatalog } from '../src/core/catalog.js';

const router = join(
  import.meta.dirname,
  '..',
  'templates/components/hook/router/files/.claude/hooks/router.sh',
);
const run = (stdin: string) =>
  spawnSync('bash', [router], { input: stdin, encoding: 'utf8', env: { PATH: '/usr/bin:/bin' } });
const prompt = (text: string) =>
  JSON.stringify({ hook_event_name: 'UserPromptSubmit', prompt: text });

describe('router.sh', () => {
  it.each([
    ['my tests are failing again', 'test-runner'],
    ['please refactor the parser', '/plan'],
    ['is there a vulnerability in the upload code?', 'security-review'],
    ['scaffold a new project', 'repo-scaffolding'],
  ])('hints for %j', (text, expected) => {
    const result = run(prompt(text));
    expect(result.status).toBe(0);
    expect(result.stdout).toContain(expected);
  });

  it('stays silent for other prompts and never fails', () => {
    for (const input of [prompt('what does this function do?'), '', 'garbage', '{}']) {
      const result = run(input);
      expect(result.status).toBe(0);
      expect(result.stdout).toBe('');
    }
  });
});

describe('workflow content', () => {
  it('ships the lean default and the opt-in extras documented in the plan', async () => {
    const catalog = await loadCatalog();
    const inDefault = catalog.components
      .filter((c) => c.presets.includes('default'))
      .map((c) => c.id);
    for (const id of [
      'command/start',
      'command/end',
      'command/plan',
      'command/commit',
      'command/learn',
      'agent/plan-reviewer',
      'agent/code-simplifier',
      'agent/build-validator',
      'agent/test-runner',
      'rule/security',
      'rule/testing',
    ]) {
      expect(inDefault).toContain(id);
    }
    for (const id of [
      'skill/repo-scaffolding',
      'skill/agent-routing',
      'skill/security-review',
      'skill/release',
      'skill/docs-writer',
      'skill/create-issue',
      'rule/repo-hygiene',
      'rule/gitflow',
      'rule/basic-gitflow',
      'hook/router',
      'command/scaffold',
      'command/fix-issue',
    ]) {
      expect(catalog.get(id), id).toBeDefined();
      expect(inDefault).not.toContain(id);
    }
  });

  it('never tells Claude to add attribution or push', async () => {
    const catalog = await loadCatalog();
    const text = catalog.components.flatMap((c) => c.files.map((f) => f.content)).join('\n');
    expect(text).not.toMatch(/Generated with/);
    expect(catalog.get('command/commit')?.files[0]?.content).toContain('Do not push');
  });
});
