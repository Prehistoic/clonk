import { beforeAll, describe, expect, it } from 'vitest';
import { type Catalog, loadCatalog } from '../src/core/catalog.js';
import { type Json, mergeJsonAdditive } from '../src/core/merge.js';

let catalog: Catalog;
beforeAll(async () => {
  catalog = await loadCatalog();
});

interface Server {
  command: string;
  args: string[];
}

const servers = (id: string): Record<string, Server> =>
  (catalog.get(id)?.merge['.mcp.json'] as unknown as { mcpServers: Record<string, Server> })
    .mcpServers;

describe('mcp/sequential-thinking', () => {
  it('starts the pinned server with npx and is opt-in', () => {
    const component = catalog.get('mcp/sequential-thinking');
    expect(servers('mcp/sequential-thinking')['sequential-thinking']).toEqual({
      command: 'npx',
      args: ['-y', '@modelcontextprotocol/server-sequential-thinking@2.2.1'],
    });
    expect(component?.presets).toEqual([]);
  });
});

describe('mcp/playwright', () => {
  it('starts the pinned server with npx, is opt-in and warns about the browser download', () => {
    const component = catalog.get('mcp/playwright');
    expect(servers('mcp/playwright')['playwright']).toEqual({
      command: 'npx',
      args: ['-y', '@playwright/mcp@0.0.87'],
    });
    expect(component?.presets).toEqual([]);
    expect(component?.tradeoffs).toContain('browser binaries');
    expect(component?.requires.join(' ')).toContain('browser');
  });
});

describe('every mcp component', () => {
  const mcpIds = (): string[] => catalog.byKind('mcp').map((c) => c.id);

  it('pins an exact version in its launch arguments', () => {
    expect(mcpIds().length).toBeGreaterThanOrEqual(3);
    for (const id of mcpIds()) {
      for (const [name, server] of Object.entries(servers(id))) {
        const pinned = server.args.some((a) => /^@?[\w./-]+(@|==)\d+\.\d+\.\d+$/.test(a));
        expect(pinned, `${id}/${name} must pin an exact version`).toBe(true);
      }
    }
  });

  it('holds no secrets: env and header values are ${VAR} references', () => {
    for (const id of mcpIds()) {
      const text = JSON.stringify(catalog.get(id)?.merge['.mcp.json']);
      expect(text, id).not.toMatch(/ghp_|github_pat_|glpat-|sk-/);
      for (const server of Object.values(servers(id))) {
        const { env = {}, headers = {} } = server as unknown as {
          env?: Record<string, string>;
          headers?: Record<string, string>;
        };
        for (const value of [...Object.values(env), ...Object.values(headers)]) {
          expect(value, id).toMatch(/^(?:Bearer )?\$\{[A-Z0-9_]+\}$/);
        }
      }
    }
  });

  it('is left out of the minimal and default presets', () => {
    for (const id of ['mcp/sequential-thinking', 'mcp/playwright']) {
      const presets = catalog.get(id)?.presets ?? [];
      expect(presets).not.toContain('minimal');
      expect(presets).not.toContain('default');
    }
  });

  it('merges into an existing .mcp.json without dropping entries', () => {
    let merged: Json = { mcpServers: { mine: { command: 'my-server' } } };
    for (const id of mcpIds()) {
      merged = mergeJsonAdditive(merged, catalog.get(id)?.merge['.mcp.json'] as unknown as Json)
        .value as Json;
    }
    const names = Object.keys((merged as { mcpServers: object }).mcpServers);
    expect(names).toEqual(
      expect.arrayContaining(['mine', 'context7', 'sequential-thinking', 'playwright']),
    );
  });
});
