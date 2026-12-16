import { describe, expect, it } from 'vitest';
import { buildProgram } from '../src/program.js';
import { getVersion } from '../src/version.js';

describe('program', () => {
  it('is named clonk', () => {
    expect(buildProgram().name()).toBe('clonk');
  });

  it('reports the package version', () => {
    expect(buildProgram().version()).toBe(getVersion());
    expect(getVersion()).toMatch(/^\d+\.\d+\.\d+/);
  });
});
