export interface CommandIO {
  out(text: string): void;
  err(text: string): void;
}

export const defaultIO: CommandIO = {
  out: (text) => process.stdout.write(`${text}\n`),
  err: (text) => process.stderr.write(`${text}\n`),
};

export const NOT_INITIALISED =
  'clonk: this project has no clonk setup yet. Run `clonk init` first.';
