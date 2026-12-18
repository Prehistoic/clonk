import { describe, expect, it } from 'vitest';
import { createFormatter, termWidth } from '../src/ui/format.js';

const plain = createFormatter({ color: false, width: 80, unicode: false });
const fancy = createFormatter({ color: true, width: 80, unicode: true });
// eslint-disable-next-line no-control-regex
const ANSI = /\u001b\[/;
// eslint-disable-next-line no-control-regex
const ANSI_ALL = /\u001b\[[0-9;]*m/g;

describe('wrap', () => {
  it('wraps at word boundaries within the width', () => {
    expect(plain.wrap('one two three four', 9)).toBe('one two\nthree\nfour');
  });

  it('indents every line and counts the indent against the width', () => {
    expect(plain.wrap('one two three', 10, 2)).toBe('  one two\n  three');
  });

  it('keeps paragraph breaks and never splits long words', () => {
    expect(plain.wrap('a\n\nsupercalifragilistic b', 6)).toBe('a\n\nsupercalifragilistic\nb');
  });

  it('defaults to the formatter width', () => {
    const narrow = createFormatter({ color: false, width: 5, unicode: false });
    expect(narrow.wrap('ab cd ef')).toBe('ab cd\nef');
  });
});

describe('table', () => {
  it('aligns columns and trims trailing space', () => {
    expect(
      plain.table([
        ['name', 'value'],
        ['a-long-name', 'x'],
      ]),
    ).toBe('name         value\na-long-name  x');
  });

  it('honours the gap', () => {
    expect(plain.table([['a', 'b']], { gap: 4 })).toBe('a    b');
  });

  it('aligns by visible width when cells are coloured', () => {
    const rows = [
      [fancy.label('ab'), 'x'],
      ['abcd', 'y'],
    ];
    const lines = fancy.table(rows).split('\n');
    expect(lines.map((line) => line.replace(ANSI_ALL, ''))).toEqual(['ab    x', 'abcd  y']);
  });

  it('wraps the last column to the width with a hanging indent', () => {
    const out = plain.table([['key', 'aaaa bbbb cccc dddd eeee']], { width: 20 });
    expect(out).toBe('key  aaaa bbbb cccc\n     dddd eeee');
  });

  it('returns an empty string for no rows', () => {
    expect(plain.table([])).toBe('');
  });
});

describe('marks', () => {
  it('uses Unicode marks when enabled', () => {
    const f = createFormatter({ color: false, width: 80, unicode: true });
    expect([f.mark('ok'), f.mark('warn'), f.mark('fail')]).toEqual(['✓', '!', '✗']);
    expect(f.mark('info')).toBe('i');
  });

  it('falls back to plain text when Unicode is disabled', () => {
    expect([plain.mark('ok'), plain.mark('warn'), plain.mark('fail'), plain.mark('info')]).toEqual([
      '[ok]',
      '[warn]',
      '[fail]',
      '[info]',
    ]);
  });

  it('colours marks when colour is on', () => {
    expect(fancy.mark('ok')).toMatch(ANSI);
    expect(fancy.mark('ok')).toContain('✓');
  });
});

describe('colour', () => {
  it('emits ANSI sequences when on', () => {
    for (const text of [fancy.heading('h'), fancy.label('l'), fancy.dim('d')]) {
      expect(text).toMatch(ANSI);
    }
  });

  it('emits no ANSI sequences when off', () => {
    const all = [
      plain.heading('h'),
      plain.label('l'),
      plain.dim('d'),
      plain.mark('ok'),
      plain.mark('fail'),
      plain.table([['a', 'b']]),
      plain.wrap('a b c', 3),
    ].join('');
    expect(all).not.toMatch(ANSI);
    expect(plain.heading('h')).toBe('h');
  });
});

describe('termWidth', () => {
  it('defaults to 80 when stdout is not a TTY', () => {
    const original = Object.getOwnPropertyDescriptor(process.stdout, 'isTTY');
    Object.defineProperty(process.stdout, 'isTTY', { value: false, configurable: true });
    try {
      expect(termWidth()).toBe(80);
    } finally {
      if (original) Object.defineProperty(process.stdout, 'isTTY', original);
      else Reflect.deleteProperty(process.stdout, 'isTTY');
    }
  });
});

describe('box', () => {
  it('draws the lines in a box with a title', () => {
    expect(plain.box(['one', 'three'], 'Hi')).toBe(
      ['+ Hi ---+', '| one   |', '| three |', '+-------+'].join('\n'),
    );
  });

  it('uses line-drawing characters and ignores colour codes when sizing', () => {
    const lines = fancy.box([fancy.dim('ab'), 'abcd']).split('\n');
    const widths = lines.map((l) => Array.from(l.replace(ANSI_ALL, '')).length);
    expect(new Set(widths).size).toBe(1);
    expect(lines[0]).toMatch(/^┌─+┐$/);
  });

  it('wraps long text inside the box and splits a word that cannot fit', () => {
    const lines = plain.box(['one two three four five six', 'x'.repeat(30)], 'T', 20).split('\n');
    expect(Math.max(...lines.map((l) => l.length))).toBeLessThanOrEqual(20);
    expect(new Set(lines.map((l) => l.length)).size).toBe(1);
    expect(lines.join('\n')).toMatch(/\| one two three\s+\|/);
  });
});
