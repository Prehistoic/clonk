import { type Catalog, loadCatalog } from '../core/catalog.js';
import { defaultFormatter } from '../ui/format.js';
import { renderCatalogListing, renderComponentText } from '../core/docs.js';

export interface InfoIO {
  out(text: string): void;
  err(text: string): void;
}

const defaultIO: InfoIO = {
  out: (text) => process.stdout.write(`${text}\n`),
  err: (text) => process.stderr.write(`${text}\n`),
};

/** Implements `clonk info [component]`. Returns the process exit code. */
export async function runInfo(
  query: string | undefined,
  options: { catalog?: Catalog; io?: InfoIO } = {},
): Promise<number> {
  const io = options.io ?? defaultIO;
  const fmt = defaultFormatter();
  const catalog = options.catalog ?? (await loadCatalog());

  if (query === undefined) {
    io.out(renderCatalogListing(catalog, fmt));
    return 0;
  }

  const component = catalog.find(query);
  if (component !== undefined) {
    io.out(renderComponentText(component, fmt));
    return 0;
  }

  const suggestions = catalog.suggest(query);
  const hint =
    suggestions.length > 0
      ? `Did you mean: ${suggestions.join(', ')}?`
      : 'Run `clonk info` to list every component.';
  io.err(`clonk: no component matches '${query}'. ${hint}`);
  return 1;
}
