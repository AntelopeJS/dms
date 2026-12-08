import { computed, ref, type Ref, shallowRef, watch } from "vue";
import type { PreviewVariables } from "../../utils/blockPreviewVariables";
import {
  type CompiledValues,
  changedValues,
  DESIGN_API,
  type DesignDocument,
  type DesignEdits,
  type DesignExportFiles,
  type DesignPaletteTokens,
  type DesignRole,
  type DesignScheme,
  type DesignSnapshot,
  type DesignValues,
  isEmptyValues,
  parseDesignAnswer,
  parseExport,
  parsePalette,
  parsePreview,
  parseWritten,
  refusalText,
} from "../../utils/designSystem";
import {
  type DesignChange,
  type DesignLogoSlot,
  type DesignPatch,
  documentHolds,
  documentPatch,
  isEmptyPatch,
  mergedPatch,
  patchOf,
  prunedPatch,
} from "../../utils/designSystemEdits";
import { designAction } from "../../utils/designSystemLabels";
import { inverseOf, logoBefore } from "../../utils/designLogoUploads";
import { designRevision } from "../../utils/designRevision";
import type { DrawnDesign } from "../../utils/mockupCaptures";
import {
  type DraftActions,
  type DraftEntry,
  type LastWrite,
  useDraftActions,
} from "./useDesignDraftActions";
import { type DesignTarget, useDesignTarget } from "./useDesignTarget";

type AuthFetch = ReturnType<typeof useAuthFetch>["$authFetch"];

/** How the palette route makes a palette from a colour: as is, as the secondary a seed derives, or as a neutral, its chroma capped. */
type PaletteDerive = "secondary" | "neutral";

async function paletteOf(
  options: DesignSystemOptions,
  hex: string,
  derive?: PaletteDerive,
): Promise<DesignPaletteTokens | undefined> {
  return parsePalette(
    await options
      .authFetch(`${DESIGN_API}/palette`, {
        method: "POST",
        body: { color: hex, derive },
      })
      .catch(() => undefined),
  );
}

/** The change that makes the own palette of `role` from `hex`, a neutral's chroma capped, or undefined when the dev server makes no palette of it. */
async function roleColorChange(
  options: DesignSystemOptions,
  role: DesignRole,
  hex: string,
): Promise<DesignChange | undefined> {
  const derive = role === "neutral" ? "neutral" : undefined;
  const palette = await paletteOf(options, hex, derive);
  return palette && { kind: "role-color", role, hex, palette };
}

/** The change that makes primary from `hex` and secondary from its hue turned, or undefined when the dev server makes no palette of it. */
async function seedChange(
  options: DesignSystemOptions,
  hex: string,
): Promise<DesignChange | undefined> {
  const [primary, secondary] = await Promise.all([
    paletteOf(options, hex),
    paletteOf(options, hex, "secondary"),
  ]);
  return primary && secondary && { kind: "seed", hex, primary, secondary };
}

/** Where the Design system mode stands: loading, ready, writing a change, or failed with why. */
export type DesignStatus = "loading" | "ready" | "writing" | "failed";

/** A write the history can take back: the change, what made it, and what undoes it. */
interface PatchEntry {
  change: DesignChange;
  forward: DesignPatch;
  inverse: DesignPatch;
  gesture?: string;
  /** Where it was written: the write query of `design/` or of the mockup's draft, the only target it is replayed into. */
  target: string;
}

type DesignEntry = PatchEntry | DraftEntry;

export interface DesignSystemOptions {
  authFetch: AuthFetch;
  /** The served URL of the project's logo of each slot in each scheme, to send back when a logo change is undone. */
  logoUrl: (slot: DesignLogoSlot, scheme: DesignScheme) => string | undefined;
  /** The mockup the editor edits, whose draft it reads and writes while the edits are drafts. */
  mockup: string;
  /** The app's base URL, under which the development server serves the drafts' files. */
  base: string;
}

/** Runs `run` on what the last call produces, one at a time: calls made while one runs keep only the latest. */
function latestOnly<T>(run: (produced: T) => Promise<void>) {
  let next: (() => Promise<T | undefined>) | undefined;
  let running: Promise<void> | undefined;
  async function pump(): Promise<void> {
    while (next) {
      const produce = next;
      next = undefined;
      const produced = await produce();
      if (produced) await run(produced);
    }
    running = undefined;
  }
  return (produce: () => Promise<T | undefined>): Promise<void> => {
    next = produce;
    running ??= pump();
    return running;
  };
}

async function compiled(
  options: DesignSystemOptions,
  patch: DesignPatch,
  query: string,
): Promise<{ values: CompiledValues; componentsCss: string } | undefined> {
  const answer = parsePreview(
    await options
      .authFetch(`${DESIGN_API}/preview${query}`, {
        method: "POST",
        body: patch,
      })
      .catch(() => undefined),
  );
  if (!answer?.ok) return undefined;
  const { values, increasedContrast = values, componentsCss } = answer.data;
  return { values: { ...values, increasedContrast }, componentsCss };
}

async function compile(
  options: DesignSystemOptions,
  patch: DesignPatch,
  query: string,
): Promise<CompiledValues | undefined> {
  return (await compiled(options, patch, query))?.values;
}

async function exportedFiles(
  options: DesignSystemOptions,
  fail: (text: string) => void,
  query: string,
): Promise<DesignExportFiles | undefined> {
  const answer = parseExport(
    await options
      .authFetch(`${DESIGN_API}/export${query}`)
      .catch(() => undefined),
  );
  if (answer?.ok) return answer.data;
  fail(answer ? refusalText(answer.error) : "the export failed");
  return undefined;
}

/** Where the logo of a slot in a scheme is served: the draft's while a draft stands, else the project's. */
function servedLogo(options: DesignSystemOptions, target: DesignTarget) {
  return (slot: DesignLogoSlot, scheme: DesignScheme) =>
    target.logoUrl(slot, scheme, options.logoUrl(slot, scheme));
}

/**
 * What a change being made draws, before it is written: `preview` asks the
 * dev server for the compile, the latest drag step only,
 * and `previewVariables` is what the page previews need over their
 * stylesheet to draw it, in both schemes, until `settle` says the stylesheet
 * holds the written design. `writtenDesign` is what they draw once no change
 * being made shows. `shownCss` is the rules of the atom settings the design
 * surfaces draw: the change's, else the design's.
 */
function useDesignDraft(
  options: DesignSystemOptions,
  snapshot: Readonly<Ref<DesignSnapshot | undefined>>,
  target: DesignTarget,
) {
  const draft = shallowRef<CompiledValues>();
  const draftCss = shallowRef<string>();
  const drawn = shallowRef<{ values: DesignValues; fingerprint: string }>();
  let generation = 0;

  const shown = computed(() => draft.value ?? snapshot.value?.values);
  const shownCss = computed(
    () => draftCss.value ?? snapshot.value?.componentsCss ?? "",
  );
  function variablesOf(values: DesignValues | undefined): PreviewVariables {
    if (!drawn.value || !values) return {};
    const changed = changedValues(drawn.value.values, values);
    const assets = target.assets.value;
    if (!assets) return isEmptyValues(changed) ? {} : changed;
    return { ...changed, assets };
  }
  const previewVariables = computed(() => variablesOf(shown.value));
  const writtenDesign = computed((): DrawnDesign | undefined => {
    const written = snapshot.value?.values;
    if (!drawn.value || !written) return undefined;
    return {
      fingerprint: drawn.value.fingerprint,
      variables: variablesOf(written),
    };
  });

  const previewOne = latestOnly<{ patch: DesignPatch; asked: number }>(
    async ({ patch, asked }) => {
      const result = await compiled(options, patch, target.writeQuery());
      if (result && asked === generation) {
        draft.value = result.values;
        draftCss.value = result.componentsCss;
      }
    },
  );

  function preview(changes: readonly DesignChange[]): Promise<void> {
    const asked = generation;
    const patch = changes
      .map(patchOf)
      .reduce<DesignPatch>((all, next) => mergedPatch(all, next), {});
    return previewOne(() => Promise.resolve({ patch, asked }));
  }

  return {
    shown,
    shownCss,
    previewVariables,
    writtenDesign,
    /** Takes the design read last as what the stylesheet holds, once it holds a change to `design/`. */
    settle: () => {
      const current = snapshot.value;
      if (!current) return;
      drawn.value = {
        values: current.projectValues ?? current.values,
        fingerprint: current.fingerprint,
      };
    },
    /** Draws `changes` without writing them, until a write lands or a later preview replaces them. */
    preview,
    /** Drops what a change being made drew, and any preview still on its way. */
    drop: () => {
      generation += 1;
      draft.value = undefined;
      draftCss.value = undefined;
    },
    /** Draws `values` as a change being made, or drops it with none. */
    show: (
      values: (DesignValues & { increasedContrast?: DesignValues }) | undefined,
    ) => {
      generation += 1;
      draftCss.value = undefined;
      draft.value = values && {
        ...values,
        increasedContrast: values.increasedContrast ?? values,
      };
    },
    /**
     * What the stylesheets hold: `design/` under a draft, as read; else the
     * first values read, which a written change reaches once the stylesheet
     * says so.
     */
    loaded: (read: DesignSnapshot) => {
      const { fingerprint } = read;
      if (read.projectValues) {
        drawn.value = { values: read.projectValues, fingerprint };
      } else drawn.value ??= { values: read.values, fingerprint };
    },
  };
}

function joinedEntry(first: PatchEntry, next: PatchEntry): PatchEntry {
  return {
    ...next,
    forward: mergedPatch(first.forward, next.forward),
    inverse: mergedPatch(next.inverse, first.inverse),
  };
}

/** The change that writes `document` in place of the design `now` holds; with nothing held, it changes nothing. */
function startChange(
  now: DesignSnapshot | undefined,
  start: string,
  document: DesignDocument,
): DesignChange {
  const patch = now?.document ? documentPatch(now.document, document) : {};
  return { kind: "start", start, patch };
}

/** The undo and redo of the design system's writes, each a change with what made it and what undoes it. */
export type DesignHistory = ReturnType<typeof useDesignHistory>;

/** The history, emptied whenever `edits` says the editor writes elsewhere: Direct to Draft or back. */
function useDesignHistory(edits: () => DesignEdits | undefined) {
  const undoStack = shallowRef<readonly DesignEntry[]>([]);
  const redoStack = shallowRef<readonly DesignEntry[]>([]);
  watch(edits, (now, before) => {
    if (before === undefined || now === before) return;
    undoStack.value = [];
    redoStack.value = [];
  });
  return {
    canUndo: computed(() => undoStack.value.length > 0),
    canRedo: computed(() => redoStack.value.length > 0),
    lastUndo: () => undoStack.value.at(-1),
    lastRedo: () => redoStack.value.at(-1),
    done: (entry: DesignEntry) => {
      const last = undoStack.value.at(-1);
      const joins =
        last !== undefined &&
        "change" in last &&
        "change" in entry &&
        entry.gesture !== undefined &&
        last.gesture === entry.gesture &&
        last.target === entry.target;
      undoStack.value = joins
        ? [...undoStack.value.slice(0, -1), joinedEntry(last, entry)]
        : [...undoStack.value, entry];
      redoStack.value = [];
    },
    undone: (entry: DesignEntry) => {
      undoStack.value = undoStack.value.slice(0, -1);
      redoStack.value = [...redoStack.value, entry];
    },
    redone: (entry: DesignEntry) => {
      redoStack.value = redoStack.value.slice(0, -1);
      undoStack.value = [...undoStack.value, entry];
    },
    clear: () => {
      undoStack.value = [];
      redoStack.value = [];
    },
  };
}

/**
 * Undo and redo of the design history: a change written back or again, the
 * draft restored or applied or discarded again. An entry is replayed only
 * into the target it was written to: when the editor now writes elsewhere,
 * the history is stale and is dropped; when the target moves while the
 * replay is in flight, it is not recorded.
 */
function historyMoves(
  history: DesignHistory,
  write: (
    change: DesignChange,
    patch: DesignPatch,
    undone: boolean,
  ) => Promise<PatchEntry | undefined>,
  drafts: DraftActions,
  queued: (task: () => Promise<void>) => Promise<void>,
  writeQuery: () => string,
) {
  const current = (entry: DesignEntry | undefined) => {
    if (entry !== undefined && entry.target !== writeQuery()) history.clear();
    return entry?.target === writeQuery() ? entry : undefined;
  };
  return {
    undo: () =>
      queued(async () => {
        const entry = current(history.lastUndo());
        if (!entry) return;
        const taken =
          "draft" in entry
            ? await drafts.draftEntry(entry, true)
            : await write(entry.change, entry.inverse, true);
        if (taken && entry.target === writeQuery()) history.undone(entry);
      }),
    redo: () =>
      queued(async () => {
        const entry = current(history.lastRedo());
        if (!entry) return;
        if ("draft" in entry) {
          const taken = await drafts.draftEntry(entry, false);
          if (taken && entry.target === writeQuery()) history.redone(entry);
          return;
        }
        const written = await write(entry.change, entry.forward, false);
        if (written) history.redone({ ...entry, inverse: written.inverse });
      }),
  };
}

/**
 * The design the editor reads, and where it stands: `load` reads it over
 * `target`, the mockup's draft while one stands, and again whenever the
 * dashboard applies a change to `design/`, made here or not, before `drawn`
 * settles on it; `fail` says why a read or a write stopped.
 */
function useDesignReads(
  options: DesignSystemOptions,
  snapshot: Ref<DesignSnapshot | undefined>,
  target: DesignTarget,
  drawn: Pick<ReturnType<typeof useDesignDraft>, "loaded" | "settle">,
) {
  const status = ref<DesignStatus>("loading");
  const problem = ref<string>();

  function fail(text: string): void {
    status.value = "failed";
    problem.value = text;
  }

  async function load(): Promise<boolean> {
    let failure = "unexpected answer";
    const answer = parseDesignAnswer(
      await options
        .authFetch(`${DESIGN_API}${target.readQuery}`)
        .catch((error: unknown) => {
          if (error instanceof Error) failure = error.message;
        }),
    );
    if (!answer?.ok) {
      fail(answer ? refusalText(answer.error) : failure);
      return false;
    }
    snapshot.value = answer.data;
    drawn.loaded(answer.data);
    if (status.value === "loading") status.value = "ready";
    return true;
  }

  watch(designRevision, () => load().finally(drawn.settle));
  return { status, problem, fail, load };
}

/**
 * The project's design system in the mockup editor: what `design/` holds and
 * compiles to, its changes written through design_update in turn, each
 * against the version read last, with an undo and redo of their own, and
 * what a change being made would draw (see {@link useDesignDraft}).
 * Undoing a logo change sends its files back.
 */
export function useDesignSystem(options: DesignSystemOptions) {
  const snapshot = shallowRef<DesignSnapshot>();
  const last = shallowRef<LastWrite>();
  const target = useDesignTarget(options.mockup, options.base, snapshot);
  const draft = useDesignDraft(options, snapshot, target);
  const { status, problem, fail, load } = useDesignReads(
    options,
    snapshot,
    target,
    draft,
  );
  const history = useDesignHistory(() => snapshot.value?.edits);
  let writes: Promise<void> = Promise.resolve();

  async function send(
    patch: DesignPatch,
    query: string,
    write: { action: string; version: string },
  ) {
    const { action, version } = write;
    const answer = parseWritten(
      await options.authFetch(`${DESIGN_API}${query}`, {
        method: "PATCH",
        body: { action, ...patch, expectedVersion: version },
      }),
    );
    if (answer?.ok) return true;
    if (answer?.error.code === "stale") {
      history.clear();
      await load();
    }
    fail(answer ? refusalText(answer.error) : "unexpected answer");
    return false;
  }

  async function write(
    change: DesignChange,
    patch: DesignPatch,
    undone: boolean,
  ): Promise<PatchEntry | undefined> {
    const before = snapshot.value?.document;
    const version = snapshot.value?.version;
    const query = target.writeQuery();
    if (!before || version === undefined || isEmptyPatch(patch)) return;
    status.value = "writing";
    const logo = undone
      ? undefined
      : await logoBefore(change, before, (slot, mode) =>
          target.logoUrl(slot, mode, options.logoUrl(slot, mode)),
        );
    const action = designAction(change, undone);
    if (!(await send(patch, query, { action, version }))) return;
    if (!(await load()) || !snapshot.value?.document) return;
    if (target.writeQuery() !== query) return;
    status.value = "ready";
    problem.value = undefined;
    last.value = { kind: change.kind, undone };
    const inverse = inverseOf(snapshot.value.document, before, logo);
    return { change, forward: patch, inverse, target: query };
  }

  function queued(task: () => Promise<void>): Promise<void> {
    writes = writes
      .then(task)
      .catch((error: unknown) => {
        fail(error instanceof Error ? error.message : "the write failed");
      })
      .finally(draft.drop);
    return writes;
  }

  const drafts = useDraftActions({
    options,
    snapshot,
    target,
    status,
    problem,
    last,
    fail,
    load,
    history,
    queued,
  });

  async function record(change: DesignChange, gesture?: string): Promise<void> {
    const document = snapshot.value?.document;
    const patch = prunedPatch(document, patchOf(change));
    if (document && documentHolds(document, patch)) return;
    const entry = await write(change, patch, false);
    if (entry) history.done({ ...entry, gesture });
  }

  return {
    snapshot,
    status,
    problem,
    last,
    shown: draft.shown,
    shownCss: draft.shownCss,
    previewVariables: draft.previewVariables,
    logoUrl: servedLogo(options, target),
    writtenDesign: draft.writtenDesign,
    isEditable: computed(() => !!snapshot.value?.document),
    canUndo: history.canUndo,
    canRedo: history.canRedo,
    load,
    preview: draft.preview,
    /** Draws a design not written yet everywhere the design shows, page previews included, or stops with none. */
    showDraft: draft.show,
    /** What `design/` with `patch` over it compiles to, nothing written and nothing drawn. */
    compile: (patch: DesignPatch) =>
      compile(options, patch, target.writeQuery()),
    /** The exported files of what `design/` holds now, or undefined, the reason shown, when the dev server refuses. */
    exported: () => exportedFiles(options, fail, target.readQuery),
    /** Writes `change` to `design/` as one entry of the design history. */
    apply: (change: DesignChange) => queued(() => record(change)),
    /** Writes `change` as part of `gesture`: the writes of one gesture make one entry of the history. */
    applyInGesture: (change: DesignChange, gesture: string) =>
      queued(() => record(change, gesture)),
    /** The change a seed colour makes, primary and secondary, to show before it is applied. */
    seedChange: (hex: string) => seedChange(options, hex),
    /** Writes the own palette of `role` made from the colour typed, with the colour as typed. */
    applyRoleColor: (role: DesignRole, hex: string) =>
      queued(async () => {
        const change = await roleColorChange(options, role, hex);
        await (change ? record(change) : fail(`${hex} is not a colour`));
      }),
    /** Writes `document` in place of the design now, as one entry of the design history named after `start`. */
    replace: (start: string, document: DesignDocument) =>
      queued(() => record(startChange(snapshot.value, start, document))),
    ...historyMoves(history, write, drafts, queued, target.writeQuery),
    ...drafts.api,
  };
}

export type DesignSystem = ReturnType<typeof useDesignSystem>;
