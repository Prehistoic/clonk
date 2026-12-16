// Generates templates/components/stack/<stack>/ from templates/stacks/<stack>/toolchain.yaml, so the
// hooks, permissions and CLAUDE.md commands cannot disagree with the toolchain. Needs a build first.
//   node scripts/generate-stacks.mjs          write the files
//   node scripts/generate-stacks.mjs --check  fail if the committed files are out of date
import { mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { STACKS } from '../dist/core/detect.js';
import { renderStackComponent } from '../dist/core/stack-gen.js';
import { loadToolchain } from '../dist/core/toolchain.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const target = join(root, 'templates', 'components', 'stack');
const check = process.argv.includes('--check');

const generated = new Map();
for (const stack of STACKS) {
  for (const [path, content] of renderStackComponent(await loadToolchain(stack))) {
    generated.set(`${stack}/${path}`, content);
  }
}

async function listExisting(dir, prefix = '') {
  let entries;
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch (error) {
    if (error.code === 'ENOENT') return [];
    throw error;
  }
  const found = [];
  for (const entry of entries) {
    const path = prefix === '' ? entry.name : `${prefix}/${entry.name}`;
    if (entry.isDirectory()) found.push(...(await listExisting(join(dir, entry.name), path)));
    else found.push(path);
  }
  return found;
}

if (check) {
  const problems = [];
  const existing = new Set(await listExisting(target));
  for (const [path, content] of generated) {
    existing.delete(path);
    let current = null;
    try {
      current = await readFile(join(target, path), 'utf8');
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
    if (current === null) problems.push(`missing: ${path}`);
    else if (current !== content) problems.push(`out of date: ${path}`);
  }
  for (const path of existing) problems.push(`stale: ${path}`);
  if (problems.length > 0) {
    console.error(
      `templates/components/stack is out of date (run \`npm run stacks\`):\n  ${problems.join('\n  ')}`,
    );
    process.exit(1);
  }
  console.log('templates/components/stack is up to date');
} else {
  await rm(target, { recursive: true, force: true });
  for (const [path, content] of generated) {
    await mkdir(dirname(join(target, path)), { recursive: true });
    await writeFile(join(target, path), content);
  }
  console.log(`wrote ${String(generated.size)} files to templates/components/stack`);
}
