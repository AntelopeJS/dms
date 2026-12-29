// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import {
  useComponentsDesign,
  useTunerWriter,
} from "../layers/dms-ui/app/entries/composables/block-preview/useComponentsDesign";
import { DEFAULT, designEditor, settle } from "./helpers/design-editor";

const PALETTES = ["violet", "red", "green", "blue", "amber", "pink"] as const;
const SEEDS = 300;
const STEPS = 25;
const ANSWER = z.object({ ok: z.boolean() }).partial();
const PAD = [
  { atom: "button", scope: "*", key: "padX", value: "4" },
  { atom: "button", scope: "*", key: "padY", value: "2" },
] as const;
const PICK = {
  atom: "button",
  scope: "primary-solid",
  key: "radius",
  value: "full",
} as const;

interface Call {
  call: string;
  ok: boolean;
  target?: string;
}

function editor() {
  const calls: Call[] = [];
  const { system, scope, named } = designEditor(
    async (design, active, url, init) => {
      design.mockupDesign = active.value;
      const answer = design.answer(url, init);
      calls.push({
        call: `${init?.method ?? "GET"} ${url}`,
        ok: ANSWER.parse(answer).ok !== false,
        ...(init?.method === "PATCH" && { target: design.wrote.at(-1) }),
      });
      return structuredClone(answer);
    },
  );
  return { system, calls, scope, named };
}

function random(seed: number): () => number {
  let state = seed >>> 0;
  return () => (state = (state * 1664525 + 1013904223) >>> 0) / 2 ** 32;
}

function picker(next: () => number) {
  return <T>(values: readonly T[]): T => {
    const value = values[Math.floor(next() * values.length)];
    if (value === undefined) throw new Error("picked from no values");
    return value;
  };
}

const OPERATIONS = [
  "write",
  "write",
  "undo",
  "undo",
  "redo",
  "switch",
  "read",
] as const;
type Operation = (typeof OPERATIONS)[number];

afterEach(() => {
  vi.unstubAllGlobals();
});

type Editor = ReturnType<typeof editor>;
type DesignSystem = Editor["system"];

/** The PATCH requests among `calls`. */
const patches = (calls: readonly Call[]) =>
  calls.filter(({ call }) => call.startsWith("PATCH"));

async function switchSystem({ system, named }: Editor): Promise<void> {
  named.value = named.value === "summer" ? "default" : "summer";
  await system.load();
  await settle();
}

async function tunedThenUndone(
  tune: (system: DesignSystem) => Promise<void> | void,
) {
  const same = editor();
  await same.system.load();
  await settle();
  await same.scope.run(() => tune(same.system));
  await settle();
  const tuned = same.calls.length;
  await same.system.undo();
  await settle();
  const sameSystem = patches(same.calls.slice(tuned));
  same.scope.stop();

  const other = editor();
  await other.system.load();
  await settle();
  await other.scope.run(() => tune(other.system));
  await settle();
  await switchSystem(other);
  const before = other.calls.length;
  await other.system.undo();
  await settle();
  const otherSystem = patches(other.calls.slice(before));
  other.scope.stop();
  return { sameSystem, otherSystem };
}

const UNDONE_INTO_DEFAULT = [
  {
    call: "PATCH /api/mockup-design?mockup=demo",
    ok: true,
    target: DEFAULT.name,
  },
];

describe("the design history, when the mockup moves to another design system", () => {
  it("undoes a Tuner pick into the system it was written to, and writes nothing once the mockup uses another (fails when a pick is recorded without its system)", async () => {
    const undone = await tunedThenUndone((system) =>
      useTunerWriter(useComponentsDesign(system)).pick(PICK),
    );

    expect(undone.sameSystem).toEqual(UNDONE_INTO_DEFAULT);
    expect(undone.otherSystem).toEqual([]);
  });

  it("undoes a pad gesture's atoms change into the system it was written to, and writes nothing once the mockup uses another (fails when an atoms change is recorded without its system)", async () => {
    const undone = await tunedThenUndone((system) =>
      useComponentsDesign(system).write(PAD),
    );

    expect(undone.sameSystem).toEqual(UNDONE_INTO_DEFAULT);
    expect(undone.otherSystem).toEqual([]);
  });
});

interface Model {
  undo: string[];
  redo: string[];
}

async function perform(
  operation: Operation,
  made: Editor,
  pick: ReturnType<typeof picker>,
): Promise<void> {
  const moves: Record<Operation, () => Promise<void> | void> = {
    write: () =>
      made.system.apply({
        kind: "role",
        role: "primary",
        palette: pick(PALETTES),
      }),
    undo: () => made.system.undo(),
    redo: () => made.system.redo(),
    switch: () => switchSystem(made),
    read: () => made.system.load().then(() => undefined),
  };
  await moves[operation]();
}

/** Updates the model with what `operation` sent, and answers why the history broke it, if it did. */
function judged(
  operation: Operation,
  made: readonly Call[],
  model: Model,
): string | undefined {
  const patch = patches(made).at(0);
  if (operation === "switch") {
    model.undo = [];
    model.redo = [];
    return patch ? `a switch wrote ${patch.call}` : undefined;
  }
  if (operation === "write" && patch?.ok && patch.target !== undefined) {
    model.undo.push(patch.target);
    model.redo = [];
  }
  if ((operation !== "undo" && operation !== "redo") || !patch) {
    return undefined;
  }
  const [from, to] =
    operation === "undo" ? [model.undo, model.redo] : [model.redo, model.undo];
  const top = from.at(-1);
  if (top !== undefined && patch.ok) {
    from.pop();
    to.push(top);
  }
  if (top === undefined)
    return `${operation} wrote ${patch.call} with no entry`;
  return patch.target === top
    ? undefined
    : `${operation} of an entry written to ${top} wrote ${patch.target}`;
}

/** Runs case `seed`: its operations, the model kept beside the history; the failures it found. */
async function failuresOf(seed: number): Promise<string[]> {
  const pick = picker(random(seed));
  const made = editor();
  await made.system.load();
  await settle();
  const model: Model = { undo: [], redo: [] };
  const log: string[] = [];
  try {
    for (let step = 0; step < STEPS; step += 1) {
      const operation = pick(OPERATIONS);
      log.push(`${operation}[${made.named.value ?? "default"}]`);
      const before = made.calls.length;
      await perform(operation, made, pick);
      await settle();
      const broken = judged(operation, made.calls.slice(before), model);
      if (broken) return [`seed ${seed}: ${broken}: ${log.join(" ")}`];
      if (!made.system.canUndo.value) model.undo = [];
      if (!made.system.canRedo.value) model.redo = [];
    }
    return [];
  } finally {
    made.scope.stop();
  }
}

describe("the design history over random runs", () => {
  it(`replays each entry only into the system it was written to, over ${SEEDS} random runs of ${STEPS} steps, the mockup switching systems and the editor reading again (fails when undo or redo writes into another system)`, async () => {
    const failures: string[] = [];
    for (let seed = 1; seed <= SEEDS; seed += 1) {
      failures.push(...(await failuresOf(seed)));
    }
    expect(failures).toEqual([]);
  }, 120_000);
});
