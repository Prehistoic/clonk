import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { sha256 } from '../src/core/hash.js';
import {
  emptyManifest,
  loadManifest,
  parseManifest,
  previousManifestPath,
  saveManifest,
} from '../src/core/manifest.js';
import { manifestPath } from '../src/core/paths.js';

let root: string;

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'clonk-manifest-'));
});

afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});

function sample() {
  const manifest = emptyManifest('0.3.0');
  manifest.files['CLAUDE.md'] = {
    hash: sha256('hello'),
    strategy: 'section',
    components: ['core/claude-md'],
    templateVersion: '0.3.0',
  };
  manifest.files['.claude/hooks/format.sh'] = {
    hash: sha256('#!/bin/sh'),
    strategy: 'file',
    components: ['hook/format'],
    templateVersion: '0.3.0',
    mode: 0o755,
  };
  return manifest;
}

function writeRaw(content: string): void {
  mkdirSync(join(root, '.clonk'), { recursive: true });
  writeFileSync(manifestPath(root), content);
}

describe('manifest round trip', () => {
  it('saves and loads the same data', async () => {
    await saveManifest(root, sample());
    const result = await loadManifest(root);
    expect(result.status).toBe('ok');
    if (result.status === 'ok') expect({ ...result.manifest.files }).toEqual({ ...sample().files });
  });

  it('writes files in sorted order so diffs stay stable', async () => {
    await saveManifest(root, sample());
    const keys = Object.keys(JSON.parse(readFileSync(manifestPath(root), 'utf8')).files);
    expect(keys).toEqual([...keys].sort());
  });

  it('leaves no temp files behind', async () => {
    await saveManifest(root, sample());
    await saveManifest(root, sample());
    expect(readdirSync(join(root, '.clonk')).sort()).toEqual(['backups', 'manifest.json']);
  });
});

describe('previous copy', () => {
  it('keeps the last good manifest when saving a new one', async () => {
    await saveManifest(root, sample());
    const next = sample();
    next.files['extra.md'] = {
      hash: sha256('x'),
      strategy: 'file',
      components: ['c'],
      templateVersion: '0.3.0',
    };
    await saveManifest(root, next);

    const previous = JSON.parse(readFileSync(previousManifestPath(root), 'utf8'));
    expect(Object.keys(previous.files)).not.toContain('extra.md');
    expect(Object.keys(JSON.parse(readFileSync(manifestPath(root), 'utf8')).files)).toContain(
      'extra.md',
    );
  });

  it('does not overwrite the last good copy with a corrupt manifest', async () => {
    await saveManifest(root, sample());
    await saveManifest(root, sample()); // creates previous.json from a good manifest
    const good = readFileSync(previousManifestPath(root), 'utf8');

    writeRaw('{broken');
    await saveManifest(root, sample());
    expect(readFileSync(previousManifestPath(root), 'utf8')).toBe(good);
  });
});

describe('loadManifest', () => {
  it('reports a missing manifest', async () => {
    expect(await loadManifest(root)).toEqual({ status: 'missing' });
  });

  it('reports invalid JSON as corrupt', async () => {
    writeRaw('{not json');
    const result = await loadManifest(root);
    expect(result.status).toBe('corrupt');
  });

  it('reports an empty file as corrupt', async () => {
    writeRaw('');
    expect((await loadManifest(root)).status).toBe('corrupt');
  });

  it('reports an unknown schema version as unsupported', async () => {
    writeRaw(JSON.stringify({ schemaVersion: 99, clonkVersion: '9.0.0', files: {} }));
    expect(await loadManifest(root)).toEqual({ status: 'unsupported', schemaVersion: 99 });
  });

  it('reports a missing schema version as unsupported', async () => {
    writeRaw(JSON.stringify({ clonkVersion: '0.3.0', files: {} }));
    expect((await loadManifest(root)).status).toBe('unsupported');
  });

  it('reports a bad entry as corrupt, naming the file', async () => {
    writeRaw(
      JSON.stringify({
        schemaVersion: 1,
        clonkVersion: '0.3.0',
        files: {
          'CLAUDE.md': {
            hash: 'nope',
            strategy: 'file',
            components: ['c'],
            templateVersion: '0.3.0',
          },
        },
      }),
    );
    const result = await loadManifest(root);
    expect(result.status).toBe('corrupt');
    if (result.status === 'corrupt') expect(result.reason).toContain('CLAUDE.md');
  });
});

describe('parseManifest security', () => {
  const entry = {
    hash: sha256('x'),
    strategy: 'file',
    components: ['c'],
    templateVersion: '0.3.0',
  };
  const make = (path: string) => ({
    schemaVersion: 1,
    clonkVersion: '0.3.0',
    files: { [path]: entry },
  });

  it.each(['../../etc/passwd', '/etc/passwd', 'a/../../b', 'dir/'])(
    'rejects the path %j',
    (path) => {
      expect(() => parseManifest(make(path))).toThrow(/unsafe path/);
    },
  );

  it('treats __proto__ as an ordinary key without polluting prototypes', () => {
    const parsed = parseManifest(
      JSON.parse(
        `{"schemaVersion":1,"clonkVersion":"0.3.0","files":{"__proto__":${JSON.stringify(entry)}}}`,
      ),
    );
    expect(Object.keys(parsed.files)).toEqual(['__proto__']);
    expect(({} as Record<string, unknown>)['hash']).toBeUndefined();
  });

  it('rejects an unknown strategy and an empty component list', () => {
    const files = (e: object) => ({
      schemaVersion: 1,
      clonkVersion: '0.3.0',
      files: { 'a.md': e },
    });
    expect(() => parseManifest(files({ ...entry, strategy: 'overwrite' }))).toThrow(/strategy/);
    expect(() => parseManifest(files({ ...entry, components: [] }))).toThrow(/components/);
  });

  it('rejects an out-of-range mode', () => {
    const bad = {
      schemaVersion: 1,
      clonkVersion: '0.3.0',
      files: { 'a.sh': { ...entry, mode: 0o7777 } },
    };
    expect(() => parseManifest(bad)).toThrow(/mode/);
  });
});
