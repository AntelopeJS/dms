// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { effectScope, nextTick } from "vue";
import { z } from "zod";
import {
  useComponentsDesign,
  useTunerWriter,
} from "../layers/dms-ui/app/entries/composables/block-preview/useComponentsDesign";
import { useDesignSystem } from "../layers/dms-ui/app/entries/composables/block-preview/useDesignSystem";
import {
  type FakeDraftDesign,
  fakeDraftDesign,
} from "./helpers/mockup-design-drafts";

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
  /** Where the fake server wrote a PATCH: the mockup's draft or `design/`. */
  target?: "draft" | "design";
}

/** The editor's design system over `design`, every request it sends recorded with whether it was answered ok. */
function editor(design: FakeDraftDesign) {
  const calls: Call[] = [];
  vi.stubGlobal("useAuthFetch", () => ({
    $authFetch: async (
      url: string,
      init?: { method?: string; body?: unknown },
    ) => {
      const answer = design.answer(url, init);
      calls.push({
        call: `${init?.method ?? "GET"} ${url}`,
        ok: ANSWER.parse(answer).ok !== false,
        ...(init?.method === "PATCH" && { target: design.wrote.at(-1) }),
      });
      return structuredClone(answer);
    },
  }));
  const scope = effectScope();
  const system = scope.run(() =>
    useDesignSystem({
      authFetch: useAuthFetch().$authFetch,
      logoUrl: () => undefined,
      mockup: "demo",
      base: "/",
      specDesign: () => undefined,
    }),
  );
  if (!system) throw new Error("the design system did not start");
  return { system, calls, scope };
}

async function settle(): Promise<void> {
  for (let round = 0; round < 5; round += 1) {
    await nextTick();
    await Promise.resolve();
  }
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

type Entry = { kind: "patch"; target?: string } | { kind: "draft" };

const OPERATIONS = [
  "write",
  "write",
  "undo",
  "undo",
  "redo",
  "toDraft",
  "toDirect",
  "apply",
  "discard",
] as const;
const ELSEWHERE = ["elsewhereDraft", "elsewhereDirect"] as const;
type Operation = (typeof OPERATIONS)[number] | (typeof ELSEWHERE)[number];

afterEach(() => {
  vi.unstubAllGlobals();
});

type DesignSystem = ReturnType<typeof editor>["system"];

/** The PATCH requests among `calls`. */
const patches = (calls: readonly Call[]) =>
  calls.filter(({ call }) => call.startsWith("PATCH"));

/**
 * Tunes through the Components mode in Draft mode, then in Direct mode
 * after another tab switched to drafts, and undoes each: the PATCH requests
 * each undo sent, and whether a draft appeared.
 */
async function tunedThenUndone(
  tune: (system: DesignSystem) => Promise<void> | void,
) {
  const drafted = fakeDraftDesign();
  const draft = editor(drafted);
  await draft.system.load();
  await settle();
  await draft.scope.run(() => tune(draft.system));
  await settle();
  const tuned = draft.calls.length;
  await draft.system.undo();
  await settle();
  const draftUndo = patches(draft.calls.slice(tuned));
  draft.scope.stop();

  const direct = fakeDraftDesign();
  direct.edits = "direct";
  const project = editor(direct);
  await project.system.load();
  await settle();
  direct.edits = "draft";
  await project.scope.run(() => tune(project.system));
  await settle();
  const before = project.calls.length;
  const draftWrites = direct.draftVersion;
  await project.system.undo();
  await settle();
  const directUndo = patches(project.calls.slice(before));
  const draftWritesByUndo = direct.draftVersion - draftWrites;
  project.scope.stop();
  return { draftUndo, directUndo, draftWritesByUndo };
}

const UNDONE_INTO_THE_DRAFT = [
  { call: "PATCH /api/mockup-design?mockup=demo", ok: true, target: "draft" },
];

describe("the design history, when another tab or an agent moves where the editor writes", () => {
  it("records no entry for a write that landed in the draft once another tab switched to drafts, so an undo writes nothing (fails when the entry is recorded after the switch is read)", async () => {
    const design = fakeDraftDesign();
    design.edits = "direct";
    const { system, calls } = editor(design);
    await system.load();
    await settle();

    design.edits = "draft";
    await system.apply({ kind: "role", role: "primary", palette: "violet" });
    await settle();
    const before = calls.length;
    await system.undo();
    await settle();

    expect(system.edits.value).toBe("draft");
    expect(patches(calls.slice(before))).toEqual([]);
    expect(design.wrote).toEqual(["draft"]);
  });

  it("undoes a Tuner pick into the target it was written to: the draft in Draft mode, and not the draft once another tab switched a Direct editor to drafts (fails when a pick is recorded without its target)", async () => {
    const undone = await tunedThenUndone((system) =>
      useTunerWriter(useComponentsDesign(system)).pick(PICK),
    );

    expect(undone.draftUndo).toEqual(UNDONE_INTO_THE_DRAFT);
    expect(undone.directUndo).toEqual([]);
    expect(undone.draftWritesByUndo).toBe(0);
  });

  it("undoes a pad gesture's atoms change into the target it was written to: the draft in Draft mode, and not the draft once another tab switched a Direct editor to drafts (fails when an atoms change is recorded without its target)", async () => {
    const undone = await tunedThenUndone((system) =>
      useComponentsDesign(system).write(PAD),
    );

    expect(undone.draftUndo).toEqual(UNDONE_INTO_THE_DRAFT);
    expect(undone.directUndo).toEqual([]);
    expect(undone.draftWritesByUndo).toBe(0);
  });

  it("keeps the history over reads that leave the target as it was", async () => {
    const design = fakeDraftDesign();
    design.edits = "direct";
    const { system } = editor(design);
    await system.load();
    await settle();
    await system.apply({ kind: "role", role: "primary", palette: "violet" });
    await settle();

    for (let read = 0; read < 3; read += 1) {
      await system.load();
      await settle();
    }

    expect(system.canUndo.value).toBe(true);
  });
});

/** What the model expects of the history: the entries undo and redo would take, each with where it was written. */
interface Model {
  undo: Entry[];
  redo: Entry[];
}

/** Carries `operation` out on the editor, or on `design` as another tab would. */
async function perform(
  operation: Operation,
  system: DesignSystem,
  design: FakeDraftDesign,
  pick: ReturnType<typeof picker>,
): Promise<void> {
  const moves: Record<Operation, () => Promise<void> | void> = {
    write: () =>
      system.apply({ kind: "role", role: "primary", palette: pick(PALETTES) }),
    undo: () => system.undo(),
    redo: () => system.redo(),
    toDraft: () => system.setEdits("draft"),
    toDirect: () => system.setEdits("direct"),
    apply: () => system.applyDraft(),
    discard: () => system.discardDraft(),
    elsewhereDraft: async () => {
      design.edits = "draft";
      await system.load();
    },
    elsewhereDirect: async () => {
      if (!design.draft) design.edits = "direct";
      await system.load();
    },
  };
  await moves[operation]();
}

/** Why an undo or a redo that wrote `patch` or `moved` broke the model's top entry, or undefined when it kept to it. */
function brokenReplay(
  top: Entry | undefined,
  patch: Call | undefined,
  moved: Call | undefined,
): string | undefined {
  const wrote = patch?.call ?? moved?.call;
  if (!top) return `wrote ${wrote} with no entry`;
  if (top.kind === "patch" && (!patch || patch.target !== top.target)) {
    return `of an entry written to ${top.target} wrote ${wrote}`;
  }
  if (top.kind === "draft" && !moved) return `of a draft entry wrote ${wrote}`;
  return undefined;
}

/** Updates the model with what `operation` sent, and answers why the history broke it, if it did. */
function judged(
  operation: Operation,
  made: readonly Call[],
  model: Model,
): string | undefined {
  const patch = made.find(({ call }) =>
    call.startsWith("PATCH /api/mockup-design"),
  );
  const moved = made.find(({ call }) =>
    /draft\/(?:apply|discard|restore)/u.test(call),
  );
  const recorded =
    operation === "write" && patch?.ok
      ? { kind: "patch" as const, target: patch.target }
      : (operation === "apply" || operation === "discard") && moved?.ok
        ? { kind: "draft" as const }
        : undefined;
  if (recorded) {
    model.undo.push(recorded);
    model.redo = [];
  }
  if ((operation !== "undo" && operation !== "redo") || !(patch || moved)) {
    return undefined;
  }
  const [from, to] =
    operation === "undo" ? [model.undo, model.redo] : [model.redo, model.undo];
  const top = from.at(-1);
  const broken = brokenReplay(top, patch, moved);
  if (top && (patch?.ok || moved?.ok)) {
    from.pop();
    to.push(top);
  }
  return broken === undefined ? undefined : `${operation} ${broken}`;
}

/** Runs case `seed`: its operations, the model kept beside the history; the failures it found. */
async function failuresOf(seed: number, elsewhere: boolean): Promise<string[]> {
  const pick = picker(random(seed));
  const design = fakeDraftDesign();
  design.edits = pick(["direct", "draft"] as const);
  const { system, calls, scope } = editor(design);
  await system.load();
  await settle();
  const model: Model = { undo: [], redo: [] };
  const log: string[] = [];
  const operations: readonly Operation[] = elsewhere
    ? [...OPERATIONS, ...ELSEWHERE]
    : OPERATIONS;
  try {
    for (let step = 0; step < STEPS; step += 1) {
      const operation = pick(operations);
      log.push(`${operation}[${design.edits}${design.draft ? "+d" : ""}]`);
      const before = calls.length;
      await perform(operation, system, design, pick);
      await settle();
      const broken = judged(operation, calls.slice(before), model);
      if (broken) return [`seed ${seed}: ${broken}: ${log.join(" ")}`];
      if (!system.canUndo.value) model.undo = [];
      if (!system.canRedo.value) model.redo = [];
    }
    return [];
  } finally {
    scope.stop();
  }
}

describe("the design history over random runs", () => {
  for (const elsewhere of [false, true]) {
    it(`replays each entry only into the target it was written to, over ${SEEDS} random runs of ${STEPS} steps${elsewhere ? ", other tabs switching and the editor reading it" : ""} (fails when undo or redo writes into another target)`, async () => {
      const failures: string[] = [];
      for (let seed = 1; seed <= SEEDS; seed += 1) {
        failures.push(...(await failuresOf(seed, elsewhere)));
      }
      expect(failures).toEqual([]);
    }, 120_000);
  }
});
