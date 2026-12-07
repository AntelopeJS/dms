import { vi } from "vitest";
import {
  createSaveCore,
  type ConflictEdit,
  type RefusedEdit,
  type SaveCoreOptions,
  type SaveEdit,
} from "../../layers/dms-ui/app/entries/composables/block-save/saveCore";
import type {
  BlockSaveConfirm,
  BlockSaveMode,
  BlockSaveRequest,
  BlockSaveResponse,
} from "../../layers/dms-ui/app/types/block-save.generated";
import { defined } from "./defined";

export interface Cell {
  id: string;
  value: number;
  previous: number;
}

export interface Reply extends BlockSaveResponse<number> {
  rows?: string[];
}

interface Pending {
  request: BlockSaveRequest<Cell>;
  resolve: (reply: Reply) => void;
  reject: (error: Error) => void;
}

export const cell = (id: string, value: number, previous: number): Cell => ({
  id,
  value,
  previous,
});

export const mergeCells = (
  earlier: Cell | undefined,
  later: Cell,
): Cell | null => {
  const previous = earlier?.previous ?? later.previous;
  return later.value === previous ? null : { ...later, previous };
};

export const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

export function deferred<T>() {
  let resolve: (value: T) => void = () => undefined;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

export const changesIn = (request: BlockSaveRequest<Cell> | undefined) =>
  defined(request).changes;

/** A route whose requests wait until the test answers them. */
export function server() {
  const pending: Pending[] = [];
  const sent: BlockSaveRequest<Cell>[] = [];
  const send = (request: BlockSaveRequest<Cell>) =>
    new Promise<Reply>((resolve, reject) => {
      sent.push(request);
      pending.push({ request, resolve, reject });
    });
  const answer = async (reply: Reply | Error = {}) => {
    const next = pending.shift();
    if (!next) throw new Error("No request is waiting.");
    if (reply instanceof Error) next.reject(reply);
    else next.resolve(reply);
    await flush();
  };
  const drain = async () => {
    while (pending.length) await answer({});
  };
  return { pending, sent, send, answer, drain };
}

/** A core whose requests wait until the test answers them, and what its callbacks were told. */
export function harness(
  mode: BlockSaveMode = "immediate",
  overrides: Partial<SaveCoreOptions<Cell, number, Reply>> = {},
) {
  const route = server();
  const answered: { response: Reply; written: Cell[] }[] = [];
  const saved: Cell[][] = [];
  const refused: RefusedEdit<Cell>[][] = [];
  const conflicts: ConflictEdit<Cell, number>[] = [];
  const gone: SaveEdit<Cell, number>[][] = [];
  const shown: [number, Cell][] = [];
  const declined = { count: 0 };
  const confirm = vi.fn<(question: BlockSaveConfirm) => Promise<boolean>>(
    async () => true,
  );
  const core = createSaveCore<Cell, number, Reply>({
    keyOf: (change) => change.id,
    merge: mergeCells,
    mode: () => mode,
    send: route.send,
    confirm,
    describeError: (error) =>
      error instanceof Error ? error.message : "request failed",
    showCurrent: (current, change) => shown.push([current, change]),
    onAnswer: (response, written) => answered.push({ response, written }),
    onSaved: (written) => saved.push(written),
    onRefused: (edits) => refused.push(edits),
    onConflict: (edit) => conflicts.push(edit),
    onGone: (edits) => gone.push(edits),
    onDeclined: () => {
      declined.count += 1;
    },
    ...overrides,
  });
  return {
    core,
    pending: route.pending,
    sent: route.sent,
    answered,
    saved,
    refused,
    conflicts,
    gone,
    shown,
    declined,
    confirm,
    answer: route.answer,
    drain: route.drain,
  };
}
