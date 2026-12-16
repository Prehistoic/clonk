export interface CommandIO {
  out(text: string): void;
  err(text: string): void;
}

export const defaultIO: CommandIO = {
  out: (text) => process.stdout.write(`${text}\n`),
  err: (text) => process.stderr.write(`${text}\n`),
};

export const NOT_INITIALISED =
  'clonk: there is no clonk setup here yet. Run `clonk init` (or `clonk user init` for ~/.claude) first.';
