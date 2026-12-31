import type { isObject } from "../../../../dms-core/app/utils/type-check";
import { isNumber, isString } from "../../../../dms-core/app/utils/type-check";
import {
  isPageState,
  parseMockupState,
  type MockupPageState,
  type MockupState,
} from "./mockup";
import { isRecord } from "./recordGuards";

/** The keys of a state besides its name, revision and pages. */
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

/** The keys of a state besides its name, revision and pages: each is sent whole when it changed. */
const STATE_FIELDS = allFields([
  "title",
  "firstPageDrawing",
  "specMissing",
  "specUnreadable",
  "spaces",
  "flows",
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

type StateField = (typeof STATE_FIELDS)[number];

/** The fields a state can lose: every one but its issues, which it always lists. */
type DroppableField = Exclude<StateField, "issues">;

/**
 * What changed from the state the stream sent last to the state now: the
 * revision it was diffed against, the revision it leads to, the fields that
 * changed, and for the pages the ones that changed or came whole, the ids of
 * the ones that went, and the ids in order when the order changed.
 */
export interface MockupStatePatch {
  /** The revision of the state the patch applies to, and only to. */
  from: number;
  revision: number;
  set?: Partial<Pick<MockupState, StateField>>;
  unset?: DroppableField[];
  pages?: {
    changed: MockupPageState[];
    removed: string[];
    order?: string[];
  };
}

const FIELD_NAMES: ReadonlySet<string> = new Set(STATE_FIELDS);

function isField(value: Parameters<typeof isString>[0]): value is StateField {
  return isString(value) && FIELD_NAMES.has(value);
}

function isDroppable(
  value: Parameters<typeof isString>[0],
): value is DroppableField {
  return isField(value) && value !== "issues";
}

/** The fields a patch sets, each as a state holds it, or undefined when one is no such value. */
function parseSet(
  set: Parameters<typeof isObject>[0],
): MockupStatePatch["set"] | undefined {
  if (!isRecord(set) || !Object.keys(set).every(isField)) return undefined;
  const parsed = parseMockupState({
    name: "patch",
    revision: 0,
    pages: [],
    issues: [],
    ...set,
  });
  if (!parsed) return undefined;
  return Object.fromEntries(
    Object.keys(set).flatMap((field) =>
      isField(field) ? [[field, parsed[field]]] : [],
    ),
  );
}

function parsePages(
  pages: Parameters<typeof isObject>[0],
): MockupStatePatch["pages"] | undefined {
  if (!isRecord(pages)) return undefined;
  const { changed, removed, order } = pages;
  const isIds = (ids: Parameters<typeof isObject>[0]) =>
    Array.isArray(ids) && ids.every(isString);
  if (
    !Array.isArray(changed) ||
    !changed.every(isPageState) ||
    !isIds(removed) ||
    !Array.isArray(removed) ||
    (order !== undefined && !isIds(order))
  ) {
    return undefined;
  }
  return {
    changed,
    removed: removed.filter(isString),
    ...(Array.isArray(order) && { order: order.filter(isString) }),
  };
}

/** The patch a stream event carries, or undefined when the data is not one. */
export function parseStatePatch(
  value: Parameters<typeof isObject>[0],
): MockupStatePatch | undefined {
  if (!isRecord(value) || !isNumber(value.revision) || !isNumber(value.from)) {
    return undefined;
  }
  const set = value.set === undefined ? undefined : parseSet(value.set);
  const pages = value.pages === undefined ? undefined : parsePages(value.pages);
  const unset = value.unset;
  const isValid =
    (value.set === undefined || set !== undefined) &&
    (value.pages === undefined || pages !== undefined) &&
    (unset === undefined || (Array.isArray(unset) && unset.every(isDroppable)));
  if (!isValid) return undefined;
  return {
    from: value.from,
    revision: value.revision,
    ...(set && { set }),
    ...(Array.isArray(unset) && { unset: unset.filter(isDroppable) }),
    ...(pages && { pages }),
  };
}

/** The pages of `state` with `patch` applied, an unchanged page being the object it was. */
function patchedPages(
  state: MockupState,
  pages: NonNullable<MockupStatePatch["pages"]>,
): MockupPageState[] | undefined {
  const byId = new Map(state.pages.map((page) => [page.id, page]));
  for (const id of pages.removed) byId.delete(id);
  for (const page of pages.changed) byId.set(page.id, page);
  const order = pages.order ?? state.pages.map((page) => page.id);
  const ordered = order.flatMap((id) => byId.get(id) ?? []);
  return ordered.length === order.length ? ordered : undefined;
}

/**
 * `state` as `patch` changes it: the new revision, the fields it sets and
 * drops, and the pages it changes, adds, removes and reorders. Every page the
 * patch leaves alone is the object `state` already held, so nothing that
 * watches it fires. Undefined when `state` is not the revision the patch was
 * diffed against, or the patch names a page `state` has not and the patch does
 * not bring: the viewer then opens the stream again, which sends the state
 * whole.
 */
export function applyStatePatch(
  state: MockupState,
  patch: MockupStatePatch,
): MockupState | undefined {
  if (patch.from !== state.revision) return undefined;
  const pages = patch.pages ? patchedPages(state, patch.pages) : state.pages;
  if (!pages) return undefined;
  const next: MockupState = {
    ...state,
    ...patch.set,
    pages,
    revision: patch.revision,
  };
  for (const field of patch.unset ?? []) Reflect.deleteProperty(next, field);
  return next;
}
