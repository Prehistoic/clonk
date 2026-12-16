import { describe, expect, it } from 'vitest';
import { compareVersions, isNewer, isValidVersion } from '../src/core/semver.js';

describe('semver', () => {
  it('validates versions', () => {
    for (const ok of ['1.2.3', 'v1.2.3', '0.0.0', '1.2.3-rc.1'])
      expect(isValidVersion(ok)).toBe(true);
    for (const bad of ['1.2', '1.2.3.4', 'latest', '', '../1.2.3', '1.2.3/x']) {
      expect(isValidVersion(bad)).toBe(false);
    }
  });

  it('compares numerically, not as strings', () => {
    expect(compareVersions('1.10.0', '1.9.0')).toBe(1);
    expect(compareVersions('1.2.3', '1.2.3')).toBe(0);
    expect(compareVersions('0.9.9', '1.0.0')).toBe(-1);
    expect(compareVersions('v2.0.0', '2.0.0')).toBe(0);
  });

  it('ranks pre-releases below the release and orders them', () => {
    expect(compareVersions('1.0.0-rc.1', '1.0.0')).toBe(-1);
    expect(compareVersions('1.0.0', '1.0.0-rc.1')).toBe(1);
    expect(compareVersions('1.0.0-rc.2', '1.0.0-rc.10')).toBe(-1);
    expect(compareVersions('1.0.0-alpha', '1.0.0-beta')).toBe(-1);
    expect(compareVersions('1.0.0-1', '1.0.0-alpha')).toBe(-1);
    expect(compareVersions('1.0.0-rc', '1.0.0-rc.1')).toBe(-1);
  });

  it('throws on invalid input instead of guessing', () => {
    expect(() => compareVersions('nope', '1.0.0')).toThrow(/invalid/);
  });

  it('isNewer is strict', () => {
    expect(isNewer('1.1.0', '1.0.0')).toBe(true);
    expect(isNewer('1.0.0', '1.0.0')).toBe(false);
    expect(isNewer('0.9.0', '1.0.0')).toBe(false);
  });
});
