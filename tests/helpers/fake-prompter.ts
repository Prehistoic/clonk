import {
  CANCEL,
  type Cancel,
  type Choice,
  type Prompter,
  type Spinner,
} from '../../src/ui/prompter.js';

type Answer = unknown | ((options: never) => unknown);

export interface Recorded {
  kind: string;
  text: string;
}

/**
 * A Prompter that answers from a script, in order, and records everything shown. An unexpected
 * extra prompt fails the test loudly instead of hanging, and unused answers can be checked.
 */
export class FakePrompter implements Prompter {
  readonly events: Recorded[] = [];
  readonly asked: string[] = [];
  private readonly queue: Answer[];

  constructor(answers: Answer[]) {
    this.queue = [...answers];
  }

  get remaining(): number {
    return this.queue.length;
  }

  shown(kind: string): string[] {
    return this.events.filter((e) => e.kind === kind).map((e) => e.text);
  }

  private next<O>(kind: string, message: string, options: O): unknown {
    this.asked.push(`${kind}: ${message}`);
    if (this.queue.length === 0) throw new Error(`unexpected ${kind} prompt: ${message}`);
    const answer = this.queue.shift();
    return typeof answer === 'function' ? (answer as (o: O) => unknown)(options) : answer;
  }

  intro = (title: string): void => void this.events.push({ kind: 'intro', text: title });
  outro = (message: string): void => void this.events.push({ kind: 'outro', text: message });
  cancelled = (message: string): void =>
    void this.events.push({ kind: 'cancelled', text: message });
  note = (message: string, title?: string): void =>
    void this.events.push({ kind: 'note', text: `${title ?? ''}\n${message}` });
  info = (message: string): void => void this.events.push({ kind: 'info', text: message });
  warn = (message: string): void => void this.events.push({ kind: 'warn', text: message });
  error = (message: string): void => void this.events.push({ kind: 'error', text: message });

  async select<T extends string>(options: {
    message: string;
    choices: Choice<T>[];
    initial?: T;
  }): Promise<T | Cancel> {
    return this.next('select', options.message, options) as T | Cancel;
  }

  async multiselect<T extends string>(options: {
    message: string;
    choices: Choice<T>[];
    initial: T[];
  }): Promise<T[] | Cancel> {
    return this.next('multiselect', options.message, options) as T[] | Cancel;
  }

  async groupMultiselect<T extends string>(options: {
    message: string;
    groups: Record<string, Choice<T>[]>;
    initial: T[];
  }): Promise<T[] | Cancel> {
    return this.next('groupMultiselect', options.message, options) as T[] | Cancel;
  }

  async confirm(options: { message: string; initial?: boolean }): Promise<boolean | Cancel> {
    return this.next('confirm', options.message, options) as boolean | Cancel;
  }

  spinner(): Spinner {
    return {
      start: (message) => void this.events.push({ kind: 'spinner-start', text: message }),
      stop: (message) => void this.events.push({ kind: 'spinner-stop', text: message }),
      fail: (message) => void this.events.push({ kind: 'spinner-fail', text: message }),
    };
  }
}

export { CANCEL };
/** Answer helper: accept whatever the prompt offered as its initial selection. */
export const acceptInitial = (options: { initial: unknown }): unknown => options.initial;
