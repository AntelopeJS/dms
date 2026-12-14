import type { MockupPageState, MockupState } from "./state";

/** The keys of a {@link MockupState} besides its name, its revision and its pages: each is sent whole when it changed. */
type FieldKey = Exclude<keyof MockupState, "name" | "revision" | "pages">;

/**
 * `fields` as the tuple it is, when it lists every {@link FieldKey}: a key
 * added to {@link MockupState} and left out of the list is an argument of
 * type `never`, so the file stops compiling.
 */
function allFields<const Listed extends readonly FieldKey[]>(
  fields: Listed &
    ([Exclude<FieldKey, Listed[number]>] extends [never] ? unknown : never),
): Listed {
  return fields;
}

/** The keys of a {@link MockupState} besides its name, its revision and its pages: each is sent whole when it changed. */
const STATE_FIELDS = allFields([
  "title",
  "firstPageDrawing",
  "specMissing",
  "specUnreadable",
  "categories",
  "sidebar",
  "topBar",
  "dock",
  "modules",
  "entities",
  "tenants",
  "connection",
  "settings",
  "modulePages",
  "moduleComponents",
  "absentModules",
  "issues",
  "warnings",
]);

export type StateField = (typeof STATE_FIELDS)[number];

/**
 * What changed from the state a viewer last received to the one it should
 * have now. A viewer holding the first state and applying the patch holds the
 * second, with every page that did not change as the object it already had.
 */
export interface MockupStatePatch {
  /** The revision of the state the patch was diffed against: a viewer applies it only to the state of that revision. */
  from: number;
  /** The revision of the state the patch leads to. */
  revision: number;
  /** The fields whose value changed, each with its new value. A field that did not change has no key. */
  set?: Partial<Pick<MockupState, StateField>>;
  /** The fields the state had and has no more. */
  unset?: StateField[];
  /** Present when a page changed, came or went, or the pages changed places. */
  pages?: {
    /** The pages that are new or whose content changed, whole. */
    changed: MockupPageState[];
    /** The ids of the pages that are gone. */
    removed: string[];
    /** The ids of the pages in their order; absent when the order did not change. */
    order?: string[];
  };
}

/**
 * A state with each part of it written out once as JSON: what two states are
 * compared by, so a state is written out once however many viewers it is
 * sent to, and a comparison is string equality.
 */
export interface MockupStateDigest {
  state: MockupState;
  fields: ReadonlyMap<StateField, string>;
  pages: ReadonlyMap<string, string>;
}

/** The digest of `state`. */
export function stateDigestOf(state: MockupState): MockupStateDigest {
  const fields = new Map<StateField, string>();
  for (const field of STATE_FIELDS) {
    const value = state[field];
    if (value !== undefined) fields.set(field, JSON.stringify(value));
  }
  return {
    state,
    fields,
    pages: new Map(state.pages.map((page) => [page.id, JSON.stringify(page)])),
  };
}

function idsOf(state: MockupState): string[] {
  return state.pages.map((page) => page.id);
}

function isSameIds(left: readonly string[], right: readonly string[]): boolean {
  return (
    left.length === right.length && left.every((id, at) => id === right[at])
  );
}

/** The fields of `next` that changed from `previous`, and the ones it lost. */
function diffFields(
  previous: MockupStateDigest,
  next: MockupStateDigest,
): Pick<MockupStatePatch, "set" | "unset"> {
  const set: Partial<Pick<MockupState, StateField>> = {};
  const unset: StateField[] = [];
  for (const field of STATE_FIELDS) {
    const before = previous.fields.get(field);
    const after = next.fields.get(field);
    if (after === before) continue;
    if (after === undefined) unset.push(field);
    else Object.assign(set, { [field]: next.state[field] });
  }
  return {
    ...(Object.keys(set).length > 0 && { set }),
    ...(unset.length > 0 && { unset }),
  };
}

/** The pages of `next` that changed from `previous`, the ones that went, and the order when it changed. */
function diffPages(
  previous: MockupStateDigest,
  next: MockupStateDigest,
): MockupStatePatch["pages"] {
  const changed = next.state.pages.filter(
    (page) => next.pages.get(page.id) !== previous.pages.get(page.id),
  );
  const nextIds = idsOf(next.state);
  const removed = idsOf(previous.state).filter((id) => !next.pages.has(id));
  const isReordered = !isSameIds(idsOf(previous.state), nextIds);
  if (changed.length === 0 && removed.length === 0 && !isReordered) {
    return undefined;
  }
  return { changed, removed, ...(isReordered && { order: nextIds }) };
}

/**
 * What a viewer holding the state of `previous` needs to hold the state of
 * `next`: the new revision, the fields that changed, and for the pages the
 * ones that changed or came whole, the ids of the ones that went, and the
 * order when it changed. Nothing of a page that stayed as it was.
 */
export function diffState(
  previous: MockupStateDigest,
  next: MockupStateDigest,
): MockupStatePatch {
  const pages = diffPages(previous, next);
  return {
    from: previous.state.revision,
    revision: next.state.revision,
    ...diffFields(previous, next),
    ...(pages && { pages }),
  };
}
