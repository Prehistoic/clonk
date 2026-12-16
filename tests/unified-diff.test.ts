import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { unifiedDiff } from '../src/core/unified-diff.js';

const labels = { oldLabel: 'a/file', newLabel: 'b/file' };
const lines = (...l: string[]) => `${l.join('\n')}\n`;

describe('unifiedDiff', () => {
  it('returns nothing for identical text', () => {
    expect(unifiedDiff('same\n', 'same\n', labels)).toBe('');
  });

  it('shows a changed line with context', () => {
    const diff = unifiedDiff(
      lines('a', 'b', 'c', 'd', 'e'),
      lines('a', 'b', 'X', 'd', 'e'),
      labels,
    );
    expect(diff).toBe(
      ['--- a/file', '+++ b/file', '@@ -1,5 +1,5 @@', ' a', ' b', '-c', '+X', ' d', ' e', ''].join(
        '\n',
      ),
    );
  });

  it('shows pure additions and deletions', () => {
    expect(unifiedDiff(lines('a'), lines('a', 'b'), labels)).toBe(
      ['--- a/file', '+++ b/file', '@@ -1 +1,2 @@', ' a', '+b', ''].join('\n'),
    );
    expect(unifiedDiff(lines('a', 'b'), lines('a'), labels)).toBe(
      ['--- a/file', '+++ b/file', '@@ -1,2 +1 @@', ' a', '-b', ''].join('\n'),
    );
  });

  it('handles creating from and emptying to nothing', () => {
    expect(unifiedDiff('', lines('a'), labels)).toContain('@@ -0,0 +1 @@\n+a');
    expect(unifiedDiff(lines('a'), '', labels)).toContain('@@ -1 +0,0 @@\n-a');
  });

  it('splits distant changes into separate hunks and merges close ones', () => {
    const old = lines(...Array.from({ length: 30 }, (_, i) => `line${i}`));
    const far = old.replace('line2\n', 'CHANGED2\n').replace('line27\n', 'CHANGED27\n');
    expect(unifiedDiff(old, far, labels).match(/^@@/gm)).toHaveLength(2);
    const near = old.replace('line10\n', 'X\n').replace('line13\n', 'Y\n');
    expect(unifiedDiff(old, near, labels).match(/^@@/gm)).toHaveLength(1);
  });

  it('notices a missing newline at the end of the file', () => {
    expect(unifiedDiff('a\nb', 'a\nb\n', labels)).toBe(
      [
        '--- a/file',
        '+++ b/file',
        '@@ -1,2 +1,2 @@',
        ' a',
        '-b',
        '\\ No newline at end of file',
        '+b',
        '',
      ].join('\n'),
    );
  });

  it('can be applied by patch(1) to produce the new text', () => {
    const dir = mkdtempSync(join(tmpdir(), 'clonk-diff-'));
    try {
      const old = lines(...Array.from({ length: 40 }, (_, i) => `line ${i}`));
      const next = old
        .replace('line 3\n', 'line three\nextra\n')
        .replace('line 20\n', '')
        .replace('line 38\n', 'last change\n');
      writeFileSync(join(dir, 'file'), old);
      writeFileSync(join(dir, 'change.diff'), unifiedDiff(old, next, labels));
      execFileSync('patch', ['-s', 'file', 'change.diff'], { cwd: dir });
      expect(execFileSync('cat', [join(dir, 'file')], { encoding: 'utf8' })).toBe(next);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
