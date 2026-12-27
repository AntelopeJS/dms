import { computed, ref, type Ref, shallowRef, watch } from "vue";
import {
  DESIGN_API,
  type DesignDocument,
  type DesignExportFiles,
  type DesignRole,
  type DesignScheme,
  type DesignSnapshot,
  parseDesignAnswer,
  parseExport,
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
  patchOf,
  prunedPatch,
} from "../../utils/designSystemEdits";
import { designAction, writePhrases } from "../../utils/designSystemLabels";
import type { SummaryPhrase } from "../../utils/mockupVersions";
import {
  type PreviewedDesign,
  previewedLogoUrl,
} from "../../utils/designVersions";
import { inverseOf, logoBefore } from "../../utils/designLogoUploads";
import {
  designRevision,
  designSystemRevision,
} from "../../utils/designRevision";
import { roleColorChange, seedChange } from "./designColorChanges";
import {
  type DesignHistory,
  historyMoves,
  type PatchEntry,
  useDesignHistory,
} from "./useDesignHistory";
import { type DesignTarget, useDesignTarget } from "./useDesignTarget";
import { compile, useUnwrittenDesign } from "./useUnwrittenDesign";

type AuthFetch = ReturnType<typeof useAuthFetch>["$authFetch"];

/** A change made from what the design holds, or none when there is nothing to write. */
type MadeChange = DesignChange | undefined;

/** Where the Design system mode stands: loading, ready, writing a change, or failed with why. */
export type DesignStatus = "loading" | "ready" | "writing" | "failed";

interface LastWrite {
  kind: DesignChange["kind"];
  undone: boolean;
}

export interface DesignSystemOptions {
  authFetch: AuthFetch;
  /** The served URL of the project's logo of each slot in each scheme, to send back when a logo change is undone. */
  logoUrl: (slot: DesignLogoSlot, scheme: DesignScheme) => string | undefined;
  /** The mockup the editor edits, whose system it reads and writes. */
  mockup: string;
  /** The app's base URL, under which the development server serves the systems' files. */
  base: string;
  /** The design system the mockup's `spec.json` names, if any: the editor reads the design again whenever it changes. */
  specDesign?: () => string | undefined;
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

function servedLogo(options: DesignSystemOptions, target: DesignTarget) {
  return (slot: DesignLogoSlot, scheme: DesignScheme) =>
    target.logoUrl(slot, scheme, options.logoUrl(slot, scheme));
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

/** What `GET /api/mockup-design` answered, or why it could not be read. */
async function readDesign(options: DesignSystemOptions, query: string) {
  let failure = "unexpected answer";
  const answer = parseDesignAnswer(
    await options.authFetch(`${DESIGN_API}${query}`).catch((error: unknown) => {
      if (error instanceof Error) failure = error.message;
    }),
  );
  return { answer, failure };
}

/**
 * What the design surfaces read of the design while `previewed` shows a past
 * version of it, which comes before the design written: the logo URLs, the
 * document the board reads its brand name, vision, radius and density from,
 * the palette of each role, and `showVersion` itself, which draws a version
 * read-only everywhere the design shows, page previews included, or stops
 * with none. The design is not editable meanwhile, has nothing to undo or
 * redo, and runs no write queued meanwhile.
 */
function shownVersion(
  options: DesignSystemOptions,
  target: DesignTarget,
  snapshot: Readonly<Ref<DesignSnapshot | undefined>>,
  previewed: Ref<PreviewedDesign | undefined>,
  edits: { history: DesignHistory; load: () => Promise<boolean> },
) {
  const served = servedLogo(options, target);
  return {
    isEditable: computed(() => !previewed.value && !!snapshot.value?.document),
    canUndo: computed(() => !previewed.value && edits.history.canUndo.value),
    canRedo: computed(() => !previewed.value && edits.history.canRedo.value),
    /** Reads the design again once a restore replaced it, and forgets what the session can undo and redo, made against what the restore replaced. */
    reloadRestored: async (): Promise<void> => {
      await edits.load();
      edits.history.clear();
    },
    /** Where the logo of `slot` in `scheme` is drawn: the previewed version's, else the system's or the project's. */
    logoUrl: (slot: DesignLogoSlot, scheme: DesignScheme) =>
      previewed.value
        ? previewedLogoUrl(previewed.value, slot, scheme)
        : served(slot, scheme),
    shownDocument: computed(() =>
      previewed.value ? previewed.value.document : snapshot.value?.document,
    ),
    shownColors: computed(() =>
      previewed.value ? previewed.value.colors : (snapshot.value?.colors ?? {}),
    ),
    showVersion: (version: PreviewedDesign | undefined) => {
      previewed.value = version;
    },
    isPreviewing: computed(() => previewed.value !== undefined),
  };
}

function useDesignReads(
  options: DesignSystemOptions,
  snapshot: Ref<DesignSnapshot | undefined>,
  target: DesignTarget,
  drawn: Pick<ReturnType<typeof useUnwrittenDesign>, "loaded" | "settle">,
) {
  const status = ref<DesignStatus>("loading");
  const problem = ref<string>();
  let hasReadFailed = false;

  function fail(text: string): void {
    status.value = "failed";
    problem.value = text;
    hasReadFailed = false;
  }

  let asked = 0;
  let latest: Promise<boolean> = Promise.resolve(true);

  function taken({ answer, failure }: Awaited<ReturnType<typeof readDesign>>) {
    if (!answer?.ok) {
      fail(answer ? refusalText(answer.error) : failure);
      hasReadFailed = true;
      return false;
    }
    snapshot.value = answer.data;
    drawn.loaded(answer.data);
    if (
      status.value === "loading" ||
      (status.value === "failed" && hasReadFailed)
    ) {
      status.value = "ready";
      problem.value = undefined;
    }
    return true;
  }

  function load(): Promise<boolean> {
    asked += 1;
    const mine = asked;
    const read = readDesign(options, target.readQuery).then((result) =>
      mine === asked ? taken(result) : latest,
    );
    latest = read;
    return read;
  }

  const reload = () => load().finally(drawn.settle);
  const system = computed(() => snapshot.value?.system.name);
  watch(designRevision, reload);
  watch(
    [system, () => designSystemRevision(system.value)],
    ([now], [before]) => (now === before ? reload() : undefined),
  );
  watch(
    () => options.specDesign?.(),
    (named) =>
      named === undefined || named !== system.value ? reload() : undefined,
  );
  return { status, problem, fail, load, system };
}

/**
 * The mockup's design system in the mockup editor: what its folder holds and
 * compiles to, its changes written through design_update in turn, each
 * against the version read last, with an undo and redo of their own, and
 * what a change being made would draw (see {@link useUnwrittenDesign}).
 * Undoing a logo change sends its files back.
 */
export function useDesignSystem(options: DesignSystemOptions) {
  const snapshot = shallowRef<DesignSnapshot>();
  const last = shallowRef<LastWrite>();
  const previewed = shallowRef<PreviewedDesign>();
  const target = useDesignTarget(options.mockup, options.base, snapshot);
  const unwritten = useUnwrittenDesign(options, snapshot, target, previewed);
  const { status, problem, fail, load, system } = useDesignReads(
    options,
    snapshot,
    target,
    unwritten,
  );
  const history = useDesignHistory(() => system.value);
  let writes: Promise<void> = Promise.resolve();

  async function send(
    patch: DesignPatch,
    query: string,
    write: {
      action: string;
      version: string;
      phrases?: readonly SummaryPhrase[];
    },
  ) {
    const { action, version, phrases } = write;
    const answer = parseWritten(
      await options.authFetch(`${DESIGN_API}${query}`, {
        method: "PATCH",
        body: { action, phrases, ...patch, expectedVersion: version },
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
    taken?: readonly SummaryPhrase[],
  ): Promise<PatchEntry | undefined> {
    const before = snapshot.value?.document;
    const version = snapshot.value?.version;
    const query = target.readQuery;
    const place = target.place();
    if (!before || version === undefined || isEmptyPatch(patch)) return;
    status.value = "writing";
    const logo = undone
      ? undefined
      : await logoBefore(change, before, (slot, mode) =>
          target.logoUrl(slot, mode, options.logoUrl(slot, mode)),
        );
    const action = designAction(change, undone);
    const phrases = writePhrases(change, before, undone, taken);
    if (!(await send(patch, query, { action, version, phrases }))) return;
    if (!(await load())) return;
    status.value = "ready";
    problem.value = undefined;
    if (!snapshot.value?.document || target.place() !== place) return;
    last.value = { kind: change.kind, undone };
    const inverse = inverseOf(snapshot.value.document, before, logo);
    return {
      change,
      forward: patch,
      inverse,
      target: place,
      ...(!undone && phrases && { phrases }),
    };
  }

  function queued(task: () => Promise<void>): Promise<void> {
    writes = writes
      .then(() => (previewed.value ? undefined : task()))
      .catch((error: unknown) => {
        fail(error instanceof Error ? error.message : "the write failed");
      })
      .finally(unwritten.drop);
    return writes;
  }

  const roleColor = (role: DesignRole, hex: string) =>
    roleColorChange(options.authFetch, role, hex);

  async function record(change: MadeChange, gesture?: string): Promise<void> {
    if (!change) return;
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
    /** The query that names the mockup, which each request over the folder it reads carries. */
    query: target.readQuery,
    /** The fonts and logos of the system as the development server serves them, while the mockup reads a system that is not the ★; none while it reads the ★. */
    systemAssets: target.assets,
    ...unwritten.views,
    ...shownVersion(options, target, snapshot, previewed, { history, load }),
    load,
    preview: unwritten.preview,
    /** Drops what `preview` draws once the writes under way settle, and writes nothing. */
    cancelPreview: () => queued(() => Promise.resolve()),
    /** Draws a design not written yet everywhere the design shows, page previews included, or stops with none. */
    showUnwritten: unwritten.show,
    /** What the system with `patch` over it compiles to, nothing written and nothing drawn. */
    compile: (patch: DesignPatch) => compile(options, patch, target.readQuery),
    /** The exported files of what the system holds now, or undefined, the reason shown, when the dev server refuses. */
    exported: () => exportedFiles(options, fail, target.readQuery),
    /** Writes `change` to the system as one entry of the design history. */
    apply: (change: DesignChange) => queued(() => record(change)),
    /** Writes the change `make` gives, if any, asked once the writes before it landed: for a change made from what the design holds. */
    applyMade: (make: () => MadeChange | Promise<MadeChange>) =>
      queued(async () => record(await make())),
    /** Writes `change` as part of `gesture`: the writes of one gesture make one entry of the history. */
    applyInGesture: (change: DesignChange, gesture: string) =>
      queued(() => record(change, gesture)),
    /** The change a seed colour makes, primary and secondary, to show before it is applied. */
    seedChange: (hex: string) => seedChange(options.authFetch, hex),
    /** The change that makes the own palette of `role` from a colour, with the colour as typed; throws for text that is not one. */
    roleColor,
    /** Writes the own palette of `role` made from the colour typed, with the colour as typed. */
    applyRoleColor: (role: DesignRole, hex: string) =>
      queued(async () => record(await roleColor(role, hex))),
    /** Writes `document` in place of the design now, as one entry of the design history named after `start`. */
    replace: (start: string, document: DesignDocument) =>
      queued(() => record(startChange(snapshot.value, start, document))),
    ...historyMoves(history, write, queued, target.place),
  };
}

export type DesignSystem = ReturnType<typeof useDesignSystem>;
