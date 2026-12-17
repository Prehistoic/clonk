import * as p from '@clack/prompts';
import pc from 'picocolors';
import { CANCEL, type Cancel, type Choice, type Prompter, type Spinner } from './prompter.js';

function toOption(choice: Choice<string>): { value: string; label: string; hint?: string } {
  return {
    value: choice.value,
    label: choice.label,
    ...(choice.hint === undefined ? {} : { hint: choice.hint }),
  };
}

/** The real terminal UI. Colours follow NO_COLOR and the terminal's capabilities (picocolors). */
export function createClackPrompter(): Prompter {
  return {
    intro: (title) => p.intro(pc.bgCyan(pc.black(` ${title} `))),
    outro: (message) => p.outro(message),
    cancelled: (message) => p.cancel(message),
    note: (message, title) => p.note(message, title),
    info: (message) => p.log.info(message),
    warn: (message) => p.log.warn(message),
    error: (message) => p.log.error(message),

    async select<T extends string>(options: {
      message: string;
      choices: Choice<T>[];
      initial?: T;
    }): Promise<T | Cancel> {
      const result = await p.select<string>({
        message: options.message,
        options: options.choices.map(toOption),
        ...(options.initial === undefined ? {} : { initialValue: options.initial }),
      });
      return p.isCancel(result) ? CANCEL : (result as T);
    },

    async multiselect<T extends string>(options: {
      message: string;
      choices: Choice<T>[];
      initial: T[];
    }): Promise<T[] | Cancel> {
      const result = await p.multiselect<string>({
        message: options.message,
        options: options.choices.map(toOption),
        initialValues: options.initial,
        required: false,
      });
      return p.isCancel(result) ? CANCEL : (result as T[]);
    },

    async groupMultiselect<T extends string>(options: {
      message: string;
      groups: Record<string, Choice<T>[]>;
      initial: T[];
    }): Promise<T[] | Cancel> {
      const result = await p.groupMultiselect<string>({
        message: options.message,
        options: Object.fromEntries(
          Object.entries(options.groups).map(([group, choices]) => [group, choices.map(toOption)]),
        ),
        initialValues: options.initial,
        required: false,
      });
      return p.isCancel(result) ? CANCEL : (result as T[]);
    },

    async confirm(options): Promise<boolean | Cancel> {
      const result = await p.confirm({
        message: options.message,
        ...(options.initial === undefined ? {} : { initialValue: options.initial }),
      });
      return p.isCancel(result) ? CANCEL : result;
    },

    spinner(): Spinner {
      const spinner = p.spinner();
      return {
        start: (message) => spinner.start(message),
        stop: (message) => spinner.stop(message),
        fail: (message) => spinner.error(message),
      };
    },
  };
}
