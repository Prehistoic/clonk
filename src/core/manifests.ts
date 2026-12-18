/** The package name at the start of a requirements line (`ruff>=0.6` -> `ruff`). */
export function requirementName(line: string): string {
  return /^[A-Za-z0-9._-]+/.exec(line.trim())?.[0].toLowerCase() ?? line.trim();
}

/**
 * Adds the lines that are not there yet to a dependency file's content, or creates the content
 * when the file does not exist (`current` is null). A package that is already listed, at any
 * version, is left as the project has it.
 */
export function addLines(current: string | null, lines: readonly string[]): string | null {
  const text = current ?? '';
  const have = new Set(text.split('\n').map(requirementName));
  const missing = lines.filter((line) => !have.has(requirementName(line)));
  if (missing.length === 0) return null;
  const header = text === '' ? '# Development tools, declared by clonk.\n' : '';
  const sep = text === '' || text.endsWith('\n') ? '' : '\n';
  return `${text}${sep}${header}${missing.join('\n')}\n`;
}
