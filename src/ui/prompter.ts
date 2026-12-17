/** Returned by every prompt when the user cancels (Ctrl+C or Escape). */
export const CANCEL = Symbol('clonk.cancel');
export type Cancel = typeof CANCEL;

export interface Choice<T extends string> {
  value: T;
  label: string;
  hint?: string;
}

export interface Spinner {
  start(message: string): void;
  stop(message: string): void;
  fail(message: string): void;
}

/**
 * Everything the interactive commands need from a terminal. Commands depend on this interface and
 * not on a prompt library, so the flows can be tested with scripted answers and the look of the
 * tool lives in exactly one place (clack-prompter.ts).
 */
export interface Prompter {
  intro(title: string): void;
  outro(message: string): void;
  /** Shown when the user cancels; nothing has been written at that point. */
  cancelled(message: string): void;
  note(message: string, title?: string): void;
  info(message: string): void;
  warn(message: string): void;
  error(message: string): void;
  select<T extends string>(options: {
    message: string;
    choices: Choice<T>[];
    initial?: T;
  }): Promise<T | Cancel>;
  /** A plain multi-select; the terminal UI also supports `a` to select everything. */
  multiselect<T extends string>(options: {
    message: string;
    choices: Choice<T>[];
    initial: T[];
  }): Promise<T[] | Cancel>;
  /** A multi-select with the choices shown under group headings. */
  groupMultiselect<T extends string>(options: {
    message: string;
    groups: Record<string, Choice<T>[]>;
    initial: T[];
  }): Promise<T[] | Cancel>;
  confirm(options: { message: string; initial?: boolean }): Promise<boolean | Cancel>;
  spinner(): Spinner;
}
