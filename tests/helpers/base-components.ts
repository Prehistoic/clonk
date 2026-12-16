import type { Catalog, Component } from '../../src/core/catalog.js';

/** A fixed set of components for tests that assert exact file lists, independent of presets. */
export const BASE_IDS = [
  'core/claude-md',
  'core/permissions',
  'core/gitignore',
  'command/review',
  'rule/conventional-commits',
  'hook/guard-sensitive',
  'hook/statusline',
];

export function baseComponents(catalog: Catalog): Component[] {
  return BASE_IDS.flatMap((id) => catalog.get(id) ?? []);
}
