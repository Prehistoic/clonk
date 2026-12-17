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
  (catalog.get(id)?.merge['.mcp.json'] as { mcpServers: Record<string, Server> }).mcpServers;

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
