import { z } from "zod";
import { patchInPlace, patchOperationSchema } from "./json-patch";
import {
  isJsonObject,
  type Json,
  jsonPointer,
  type MockupIssue,
  type MockupNode,
  mockupNodeSchema,
  type MockupSpecPage,
  pointerSegments,
  specPageSchema,
  toJsonObject,
  zodIssues,
} from "./model";
import { SKETCH_DEFAULT_STATE, SKETCH_TYPE } from "./sketch";
import { SKETCH_STATE_PATTERN } from "./sketch-limits";
import { SLUG_PATTERN } from "./slug";
import { userText } from "./warning-text";

/** The windows a state opens over its page. */
export const STATE_WINDOW_TYPES = [
  "modal",
  "drawer",
  "popover",
  "panel",
] as const;
export type StateWindowType = (typeof STATE_WINDOW_TYPES)[number];

/** The node type of the window a state opens, which the compiler writes at the end of the state's tree and no spec writes. */
export const WINDOW_NODE_TYPE = "window";

const STATE_TITLE_MAX = 80;
const STATE_DESCRIPTION_MAX = 300;

/** The fields of a page a state's changes may reach. */
export const STATE_CHANGED_FIELDS: readonly string[] = [
  "tree",
  "fixtures",
  "headerActions",
  "html",
  "css",
  "height",
];

/** A window a state opens over its page: its kind, its title and the blocks it holds. */
export const stateWindowSchema = z
  .object({
    type: z.enum(STATE_WINDOW_TYPES),
    title: z.string().trim().min(1).max(STATE_TITLE_MAX),
    description: z.string().max(STATE_DESCRIPTION_MAX).optional(),
    tree: z.array(mockupNodeSchema).default([]),
  })
  .strict();
export type StateWindow = z.infer<typeof stateWindowSchema>;

/** A named state of a page: what a person sees or can do there, as what changes from the page, and the window it opens. */
export const pageStateSchema = z
  .object({
    title: z.string().trim().min(1).max(STATE_TITLE_MAX),
    description: z.string().max(STATE_DESCRIPTION_MAX).optional(),
    changes: z.array(patchOperationSchema).optional(),
    window: stateWindowSchema.optional(),
  })
  .strict();
export type PageState = z.infer<typeof pageStateSchema>;

/** What joins a page's id to the name of one of its states in the id its fixtures and its picture are kept under. */
const STATE_SEPARATOR = "~";

/** The id the fixtures and the picture of the state `state` of the page `page` are kept under, which no page takes: a page id holds no `~`. */
export function statePageId(page: string, state: string): string {
  return `${page}${STATE_SEPARATOR}${state}`;
}

/** The id a page is drawn under, its fixtures and its picture: the page's own, or the id of one of its states ({@link statePageId}). */
export const drawnPageIdSchema = z.string().refine((id) => {
  const [page = "", state, ...rest] = id.split(STATE_SEPARATOR);
  return (
    rest.length === 0 &&
    SLUG_PATTERN.test(page) &&
    (state === undefined || isStateName(state))
  );
});

/** A state a page writes as an object, checked, and its pointer in the spec. */
export interface SpecPageState {
  name: string;
  pointer: string;
  state: PageState;
}

/** What a custom page's sketch reads as its `states`: the page's own while they hold no object, else their markup alone. */
export function customSketchStates(page: MockupSpecPage): Json | undefined {
  const written = page.states;
  if (!isJsonObject(written)) return written;
  const entries = Object.entries(written);
  return entries.some(([, value]) => isJsonObject(value))
    ? Object.fromEntries(entries.filter(([, value]) => !isJsonObject(value)))
    : written;
}

/** The names of the states of each sketch of `nodes`, and the pointer of the first sketch holding each. */
function sketchStateNames(
  nodes: readonly MockupNode[],
  pointer: string,
  found = new Map<string, string>(),
): Map<string, string> {
  nodes.forEach((node, index) => {
    const at = `${pointer}/${index}`;
    const states = node.options?.states;
    if (node.type === SKETCH_TYPE && isJsonObject(states)) {
      for (const name of Object.keys(states)) {
        if (!found.has(name)) found.set(name, at);
      }
    }
    sketchStateNames(node.children ?? [], `${at}/children`, found);
  });
  return found;
}

function isStateName(name: string): boolean {
  return SKETCH_STATE_PATTERN.test(name) && name !== SKETCH_DEFAULT_STATE;
}

function readState(
  name: string,
  value: Json,
  pointer: string,
  sketches: ReadonlyMap<string, string>,
  issues: MockupIssue[],
): SpecPageState[] {
  if (!isStateName(name)) {
    issues.push({
      path: pointer,
      message: `"${name}" is no state name: a lowercase letter, then lowercase letters, digits and -, and not "${SKETCH_DEFAULT_STATE}"`,
      ...userText("Invalid state name", "Name it such as empty or refused"),
    });
    return [];
  }
  const read = pageStateSchema.safeParse(value);
  if (!read.success) {
    issues.push(...zodIssues(pointer, read.error, value));
    return [];
  }
  const state = read.data;
  const before = issues.length;
  if (!state.changes?.length && !state.window) {
    issues.push({
      path: pointer,
      message:
        "a state draws what changes from the page: write its changes or its window",
      ...userText("The state changes nothing", "Write its changes or window"),
    });
  }
  state.changes?.forEach((change, index) => {
    const reached = [
      change.path,
      ...(change.op === "move" || change.op === "copy" ? [change.from] : []),
    ];
    for (const at of reached) {
      if (STATE_CHANGED_FIELDS.includes(pointerSegments(at)[0] ?? "")) continue;
      issues.push({
        path: `${pointer}/changes/${index}/path`,
        message: `a state changes the page's ${STATE_CHANGED_FIELDS.join(", ")}: "${at}" is outside them`,
        ...userText(
          "The change reaches outside the page",
          "Change its tree, fixtures or buttons",
        ),
      });
    }
  });
  const sketch = sketches.get(name);
  if (sketch !== undefined) {
    issues.push({
      path: pointer,
      message: `the sketch at ${sketch} has a state "${name}" too: name the page's state otherwise`,
      ...userText(`Two states are named "${name}"`, "Rename the page's state"),
    });
  }
  return issues.length === before ? [{ name, pointer, state }] : [];
}

/**
 * The states the page at `pointer` writes as objects, each checked, its
 * issues reported. A custom page's markup is left to its sketch
 * ({@link customSketchStates}), which checks it; a page of blocks writes each
 * state as an object.
 */
export function readPageStates(
  page: MockupSpecPage,
  pointer: string,
  issues: MockupIssue[],
): SpecPageState[] {
  const written = page.states;
  const isCustom = page.custom === true;
  if (written === undefined) return [];
  const at = `${pointer}/states`;
  if (!isJsonObject(written)) {
    if (!isCustom) {
      issues.push({
        path: at,
        message: "states maps each state's name to the state",
        ...userText("States are not a map", "Name each state, as empty"),
      });
    }
    return [];
  }
  const sketches = sketchStateNames(page.tree, `${pointer}/tree`);
  return Object.entries(written).flatMap(([name, value]) => {
    const statePointer = `${at}${jsonPointer([name])}`;
    if (isJsonObject(value)) {
      return readState(name, value, statePointer, sketches, issues);
    }
    if (!isCustom) {
      issues.push({
        path: statePointer,
        message:
          "a state of a page of blocks is an object: its title, and its changes or its window",
        ...userText("The state is markup", "Write its title and changes"),
      });
    }
    return [];
  });
}

/** A page as one of its states draws it. */
export interface StatePage {
  /** The spec page with the state's changes applied. */
  page: MockupSpecPage;
  /**
   * Where each object and array of `page` is in the spec, by its pointer in
   * `page`: its own place in the page, or in the change that added it. One
   * the state made otherwise, such as a copy, maps to undefined.
   */
  origins: ReadonlyMap<string, string | undefined>;
}

/** Notes `origin` as the place of `value` and of each object and array in it. */
function markOrigins(
  value: Json,
  origin: string,
  marks: WeakMap<object, string>,
): void {
  if (Array.isArray(value)) {
    marks.set(value, origin);
    value.forEach((entry, index) =>
      markOrigins(entry, `${origin}/${index}`, marks),
    );
  } else if (isJsonObject(value)) {
    marks.set(value, origin);
    for (const [key, entry] of Object.entries(value)) {
      markOrigins(entry, `${origin}${jsonPointer([key])}`, marks);
    }
  }
}

/** The origin each object and array of `value` was marked with, by its pointer in `value`. */
function originsIn(
  value: Json,
  marks: WeakMap<object, string>,
  at = "",
  found = new Map<string, string | undefined>(),
): Map<string, string | undefined> {
  if (Array.isArray(value)) {
    found.set(at, marks.get(value));
    value.forEach((entry, index) =>
      originsIn(entry, marks, `${at}/${index}`, found),
    );
  } else if (isJsonObject(value)) {
    found.set(at, marks.get(value));
    for (const [key, entry] of Object.entries(value)) {
      originsIn(entry, marks, `${at}${jsonPointer([key])}`, found);
    }
  }
  return found;
}

/**
 * The page at `pagePointer` as its state `read` draws it, or the issue that
 * keeps the state from being drawn: a change that does not apply, or a page
 * that is no valid page once changed.
 */
export function statePageOf(
  page: MockupSpecPage,
  pagePointer: string,
  read: SpecPageState,
): StatePage | MockupIssue {
  const document = toJsonObject(page);
  const marks = new WeakMap<object, string>();
  markOrigins(document, pagePointer, marks);
  const changes = (read.state.changes ?? []).map((change, index) => {
    if (!("value" in change)) return change;
    const value = structuredClone(change.value);
    markOrigins(value, `${read.pointer}/changes/${index}/value`, marks);
    return { ...change, value };
  });
  const patched = patchInPlace(document, changes);
  if (!patched.ok) {
    return {
      path: `${read.pointer}/changes/${patched.index}`,
      message: `the change does not apply to the page: ${patched.message}`,
      ...userText("A change does not apply", "Point it at a part of the page"),
    };
  }
  const parsed = specPageSchema.safeParse(patched.document);
  if (!parsed.success) {
    const [first] = parsed.error.issues;
    return {
      path: read.pointer,
      message:
        `once changed, the page is no valid page: ${jsonPointer(first?.path ?? [])} ${first?.message ?? ""}`.trim(),
      ...userText("The state breaks the page", "Fix its changes"),
    };
  }
  return { page: parsed.data, origins: originsIn(patched.document, marks) };
}

/**
 * The spec pointer of what `pointer` names in a state page compiled at
 * `pagePointer`. With `exact`, only an object or an array the state page
 * holds where the spec does, else undefined; without it, the nearest place
 * the spec holds. A pointer into another page is its own.
 */
export function originOf(
  origins: ReadonlyMap<string, string | undefined>,
  pagePointer: string,
  pointer: string,
  exact = false,
): string | undefined {
  const rest = pointer.slice(pagePointer.length);
  if (
    !pointer.startsWith(pagePointer) ||
    (rest !== "" && !rest.startsWith("/"))
  )
    return pointer;
  if (exact) return origins.get(rest);
  const segments = pointerSegments(rest);
  let isOwn = false;
  for (let length = segments.length; length >= 0; length -= 1) {
    const at = jsonPointer(segments.slice(0, length));
    if (!origins.has(at)) continue;
    const origin = origins.get(at);
    if (origin === undefined) {
      isOwn = true;
      continue;
    }
    return isOwn ? origin : `${origin}${jsonPointer(segments.slice(length))}`;
  }
  return pagePointer;
}
