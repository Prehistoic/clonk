import { readFileSync } from 'node:fs';

interface PackageJson {
  version: string;
}

/** Reads the version from package.json, which sits one level above both src/ and dist/. */
export function getVersion(): string {
  const url = new URL('../package.json', import.meta.url);
  const pkg = JSON.parse(readFileSync(url, 'utf8')) as PackageJson;
  return pkg.version;
}
