import { describe, expect, it } from 'vitest';
import type { PlannedChange } from '../src/core/install.js';
import { renderReview, summariseChanges } from '../src/ui/review.js';

function change(overrides: Partial<PlannedChange>): PlannedChange {
  return {
    path: 'CLAUDE.md',
    strategy: 'section',
    components: ['core/claude-md'],
    action: 'create',
    artifact: '',
    newContent: '',
    oldContent: null,
    mode: undefined,
    keptDifferences: [],
    ...overrides,
  };
}

const changes: PlannedChange[] = [
  change({ path: '.claude/commands/review.md', strategy: 'file', components: ['command/review'] }),
  change({
    path: '.claude/settings.json',
    strategy: 'json',
    action: 'update',
    components: ['core/permissions'],
    keptDifferences: ['$schema'],
  }),
  change({ path: '.gitignore', action: 'update' }),
  change({ path: '.claude/rules/commit-messages.md', strategy: 'file', action: 'unchanged' }),
  change({
    path: 'docs/custom.md',
    strategy: 'file',
    action: 'conflict',
    reason: 'the file already exists with different content',
  }),
];

describe('renderReview', () => {
  it('lists every file with what will happen to it', () => {
    expect(renderReview(changes, { width: 100 })).toBe(
      [
        'create     .claude/commands/review.md        command/review',
        'merge      .claude/settings.json             your entries are kept (1 of your values win)',
        'update     .gitignore                        managed section only',
        'unchanged  .claude/rules/commit-messages.md  already up to date',
        'keep       docs/custom.md                    the file already exists with different content',
      ].join('\n'),
    );
  });

  it('lists files the install command writes after the planned ones and counts them', () => {
    const external = [
      { path: 'package.json', exists: true },
      { path: 'go.mod', exists: false },
    ];
    expect(renderReview(changes.slice(0, 1), { width: 100, external })).toBe(
      [
        'create     .claude/commands/review.md  command/review',
        'merge      package.json                manifest with required tools (on install)',
        'create     go.mod                      manifest with required tools (on install)',
      ].join('\n'),
    );
    expect(summariseChanges(changes.slice(0, 1), new Set(), external)).toBe(
      '2 to create, 1 to merge',
    );
  });

  it('shows dependency lines clonk writes as a manifest to create or merge', () => {
    const lines = (action: 'create' | 'update') => ({
      ...changes[0],
      path: 'requirements-dev.txt',
      strategy: 'lines' as const,
      components: [],
      action,
    });
    expect(renderReview([lines('create') as never], { width: 100 })).toMatch(
      /^create\s+requirements-dev\.txt\s+manifest with required tools$/,
    );
    expect(renderReview([lines('update') as never], { width: 100 })).toMatch(
      /^merge\s+requirements-dev\.txt\s+manifest with required tools$/,
    );
  });

  it('shows overwrites distinctly', () => {
    const out = renderReview(changes, { width: 100, overwrite: new Set(['docs/custom.md']) });
    expect(out).toContain('overwrite  docs/custom.md');
    expect(out).toContain('your version is backed up first');
  });

  it('drops a detail that does not fit instead of wrapping, on a 60-column terminal', () => {
    const lines = renderReview(changes, { width: 60 }).split('\n');
    for (const line of lines) expect(line.length).toBeLessThanOrEqual(60);
    expect(lines[0]).toBe('create     .claude/commands/review.md        command/review');
    expect(lines[1]).toBe('merge      .claude/settings.json');
    expect(lines[4]).toBe('keep       docs/custom.md');
  });

  it('contains no colour codes unless asked', () => {
    // eslint-disable-next-line no-control-regex
    expect(renderReview(changes, { width: 100 })).not.toMatch(/\u001b\[/);
  });
});

describe('summariseChanges', () => {
  it('counts each kind of change', () => {
    expect(summariseChanges(changes, new Set())).toBe(
      '1 to create, 1 to merge, 1 to update, 1 unchanged, 1 kept as they are',
    );
  });
});
