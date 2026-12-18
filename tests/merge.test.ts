import { describe, expect, it } from 'vitest';
import {
  type Json,
  mergeJson3,
  mergeJsonAdditive,
  mergeText,
  readManagedSection,
  removeManagedSection,
  upsertManagedSection,
} from '../src/core/merge.js';

const lines = (...l: string[]) => `${l.join('\n')}\n`;

describe('mergeText', () => {
  const base = lines('a', 'b', 'c', 'd', 'e');

  it('takes the template when the user changed nothing', () => {
    const next = lines('a', 'B', 'c', 'd', 'e');
    expect(mergeText(base, base, next)).toEqual({ text: next, conflicts: 0 });
  });

  it('keeps the user file when the template changed nothing', () => {
    const local = lines('a', 'b', 'c', 'D', 'e');
    expect(mergeText(base, local, base)).toEqual({ text: local, conflicts: 0 });
  });

  it('merges changes in different places cleanly', () => {
    const local = lines('a', 'b', 'c', 'D', 'e');
    const next = lines('A', 'b', 'c', 'd', 'e');
    expect(mergeText(base, local, next)).toEqual({
      text: lines('A', 'b', 'c', 'D', 'e'),
      conflicts: 0,
    });
  });

  it('collapses an identical change made on both sides', () => {
    const both = lines('a', 'X', 'c', 'd', 'e');
    expect(mergeText(base, both, both)).toEqual({ text: both, conflicts: 0 });
  });

  it('writes conflict markers when both sides changed the same line differently', () => {
    const local = lines('a', 'mine', 'c', 'd', 'e');
    const next = lines('a', 'theirs', 'c', 'd', 'e');
    const result = mergeText(base, local, next);
    expect(result.conflicts).toBe(1);
    expect(result.text).toBe(
      lines('a', '<<<<<<< yours', 'mine', '=======', 'theirs', '>>>>>>> clonk', 'c', 'd', 'e'),
    );
  });

  it('uses custom labels in the markers', () => {
    const result = mergeText('x\n', 'y\n', 'z\n', { local: 'local', next: 'clonk 0.4.0' });
    expect(result.text).toContain('<<<<<<< local');
    expect(result.text).toContain('>>>>>>> clonk 0.4.0');
  });

  it('keeps a missing trailing newline as it was', () => {
    expect(mergeText('a\nb', 'a\nb', 'a\nB').text).toBe('a\nB');
  });
});

describe('mergeJson3', () => {
  const merge = (base: Json | undefined, local: Json | undefined, next: Json | undefined) =>
    mergeJson3(base, local, next);

  it('keeps a permission the user added while the template adds a hook', () => {
    const base = { permissions: { allow: ['Bash(ls)'] }, hooks: {} };
    const local = { permissions: { allow: ['Bash(ls)', 'Bash(make)'] }, hooks: {} };
    const next = { permissions: { allow: ['Bash(ls)'] }, hooks: { PreToolUse: ['guard'] } };
    expect(merge(base, local, next)).toEqual({
      value: {
        permissions: { allow: ['Bash(ls)', 'Bash(make)'] },
        hooks: { PreToolUse: ['guard'] },
      },
      conflicts: [],
    });
  });

  it('drops what the template had in a list it no longer has, keeping what the user added', () => {
    const base = { permissions: { allow: ['a', 'b'], deny: ['x'] } };
    const local = { permissions: { allow: ['a', 'mine'], deny: ['x'] } };
    const next = { permissions: { deny: ['x'] } };
    expect(merge(base, local, next).value).toEqual({
      permissions: { allow: ['mine'], deny: ['x'] },
    });
    expect(merge(base, { permissions: { allow: ['a', 'b'], deny: ['x'] } }, next).value).toEqual(
      next,
    );
  });

  it('takes a scalar the template changed when the user did not', () => {
    expect(merge({ model: 'a' }, { model: 'a' }, { model: 'b' }).value).toEqual({ model: 'b' });
  });

  it('keeps a scalar the user changed when the template did not', () => {
    expect(merge({ model: 'a' }, { model: 'mine' }, { model: 'a' }).value).toEqual({
      model: 'mine',
    });
  });

  it('reports a conflict by path and keeps the user value', () => {
    const result = merge(
      { a: { model: 'x' } },
      { a: { model: 'mine' } },
      { a: { model: 'theirs' } },
    );
    expect(result.conflicts).toEqual(['a.model']);
    expect(result.value).toEqual({ a: { model: 'mine' } });
  });

  it('removes an array entry the template removed', () => {
    const result = merge({ allow: ['x', 'y'] }, { allow: ['x', 'y', 'mine'] }, { allow: ['x'] });
    expect(result.value).toEqual({ allow: ['x', 'mine'] });
  });

  it('does not bring back an entry the user removed', () => {
    const result = merge({ allow: ['x', 'y'] }, { allow: ['x'] }, { allow: ['x', 'y', 'new'] });
    expect(result.value).toEqual({ allow: ['x', 'new'] });
  });

  it('does not duplicate an entry both sides added', () => {
    const result = merge({ allow: [] }, { allow: ['same'] }, { allow: ['same'] });
    expect(result.value).toEqual({ allow: ['same'] });
  });

  it('compares object entries inside arrays by value', () => {
    const hook = { matcher: 'Bash', command: 'guard.sh' };
    const result = merge({ hooks: [] }, { hooks: [{ ...hook }] }, { hooks: [{ ...hook }] });
    expect(result.value).toEqual({ hooks: [hook] });
  });

  it('reports delete-versus-modify as a conflict and honours the deletion', () => {
    const result = merge({ a: 1, b: 2 }, { b: 2 }, { a: 5, b: 2 });
    expect(result.conflicts).toEqual(['a']);
    expect(result.value).toEqual({ b: 2 });
  });

  it('lets a deletion by the user stand when the template did not touch the key', () => {
    expect(merge({ a: 1, b: 2 }, { b: 2 }, { a: 1, b: 2 }).value).toEqual({ b: 2 });
  });

  it('reports a type mismatch as a conflict', () => {
    const result = merge({ a: 1 }, { a: { x: 1 } }, { a: [1] });
    expect(result.conflicts).toEqual(['a']);
  });
});

describe('mergeJsonAdditive', () => {
  it('adds what the template defines and keeps everything the user has', () => {
    const existing = { permissions: { allow: ['Bash(make)'] }, model: 'mine', custom: true };
    const desired = {
      permissions: { allow: ['Bash(ls)'], deny: ['Read(./.env)'] },
      hooks: { PreToolUse: ['guard'] },
    };
    expect(mergeJsonAdditive(existing, desired).value).toEqual({
      permissions: { allow: ['Bash(make)', 'Bash(ls)'], deny: ['Read(./.env)'] },
      model: 'mine',
      custom: true,
      hooks: { PreToolUse: ['guard'] },
    });
  });

  it('keeps the user scalar and reports the difference', () => {
    const result = mergeJsonAdditive({ model: 'mine' }, { model: 'theirs' });
    expect(result.value).toEqual({ model: 'mine' });
    expect(result.conflicts).toEqual(['model']);
  });

  it('is idempotent', () => {
    const desired = { permissions: { allow: ['a', 'b'] } };
    const once = mergeJsonAdditive({}, desired).value as Json;
    expect(mergeJsonAdditive(once, desired).value).toEqual(once);
  });
});

describe('managed sections', () => {
  const section = '<!-- clonk:begin core -->\nRules here\n<!-- clonk:end core -->';

  it('appends a section to a file that has none, leaving the user content alone', () => {
    const result = upsertManagedSection('# My project\n\nNotes.\n', 'core', 'Rules here');
    expect(result).toBe(`# My project\n\nNotes.\n\n${section}\n`);
  });

  it('creates the file content when empty', () => {
    expect(upsertManagedSection('', 'core', 'Rules here')).toBe(`${section}\n`);
  });

  it('replaces only the managed body on re-run, keeping text around it', () => {
    const original = `# Mine\n\n${section}\n\nMore of mine.\n`;
    const updated = upsertManagedSection(original, 'core', 'New rules');
    expect(updated).toBe(
      '# Mine\n\n<!-- clonk:begin core -->\nNew rules\n<!-- clonk:end core -->\n\nMore of mine.\n',
    );
  });

  it('is idempotent', () => {
    const once = upsertManagedSection('# Mine\n', 'core', 'Rules here');
    expect(upsertManagedSection(once, 'core', 'Rules here')).toBe(once);
  });

  it('reads the body back', () => {
    expect(readManagedSection(`x\n${section}\n`, 'core')).toBe('Rules here');
    expect(readManagedSection('nothing here', 'core')).toBeNull();
  });

  it('keeps two sections independent', () => {
    let text = upsertManagedSection('', 'core', 'A');
    text = upsertManagedSection(text, 'extra', 'B');
    text = upsertManagedSection(text, 'core', 'A2');
    expect(readManagedSection(text, 'core')).toBe('A2');
    expect(readManagedSection(text, 'extra')).toBe('B');
  });

  it('removes a section and the user content stays', () => {
    const text = `# Mine\n\n${section}\n\nMore of mine.\n`;
    expect(removeManagedSection(text, 'core')).toBe('# Mine\n\nMore of mine.\n');
    expect(removeManagedSection('# Mine\n', 'core')).toBe('# Mine\n');
  });

  it('refuses damaged or duplicated markers instead of guessing', () => {
    expect(() => upsertManagedSection('<!-- clonk:begin core -->\nx\n', 'core', 'y')).toThrow(
      /no end marker/,
    );
    expect(() => upsertManagedSection('x\n<!-- clonk:end core -->\n', 'core', 'y')).toThrow(
      /no begin marker/,
    );
    expect(() => upsertManagedSection(`${section}\n${section}\n`, 'core', 'y')).toThrow(
      /more than once/,
    );
  });

  it('supports hash-style markers for files like .gitignore', () => {
    const original = 'node_modules/\n';
    const once = upsertManagedSection(original, 'clonk', '.env\n.clonk/backups/', 'hash');
    expect(once).toBe(
      'node_modules/\n\n# clonk:begin clonk\n.env\n.clonk/backups/\n# clonk:end clonk\n',
    );
    expect(readManagedSection(once, 'clonk', 'hash')).toBe('.env\n.clonk/backups/');
    expect(upsertManagedSection(once, 'clonk', 'new', 'hash')).toContain('\nnew\n');
    expect(removeManagedSection(once, 'clonk', 'hash')).toBe('node_modules/\n');
    // html markers do not see hash sections and vice versa
    expect(readManagedSection(once, 'clonk')).toBeNull();
  });

  it('rejects a section id that could break out of the comment', () => {
    expect(() => upsertManagedSection('', 'a --> <b', 'x')).toThrow(/invalid section id/);
  });
});
