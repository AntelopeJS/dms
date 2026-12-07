import { isDeepStrictEqual } from "node:util";
import type {
  DesignDocument,
  DesignJson,
  DesignJsonObject,
  DesignOverlap,
  DesignTokenFile,
} from "@antelopejs/interface-dms-builder";
import { z } from "zod";
import { isJsonObject, TOKEN_FILES } from "./design-layout";

const VISION = z.string();

/**
 * A design document as the values it sets, by JSON pointer: a `theme` value
 * that is not an object, a whole token (an object with `$value`) or a group's
 * own `$` property, and `/vision`. The unit a draft changes and an overlap
 * names, since a merge patch replaces each whole. An empty object sets
 * nothing, as if it were absent, except at or under an `$extensions` key,
 * where it is vendor data kept as it is.
 */
export type DesignLeaves = ReadonlyMap<string, DesignJson>;

function escaped(key: string): string {
  return key.replaceAll("~", "~0").replaceAll("/", "~1");
}

function unescaped(token: string): string {
  return token.replaceAll("~1", "/").replaceAll("~0", "~");
}

const EXTENSIONS = "$extensions";

interface Walk {
  /** Whether the value lies in a token tree, where an object with `$value` is a whole token. */
  tokenTree: boolean;
  /** Whether the value lies at or under an `$extensions` key, where an empty object is a value. */
  extension: boolean;
}

function addLeaves(
  leaves: Map<string, DesignJson>,
  pointer: string,
  value: DesignJson,
  walk: Walk,
): void {
  const isObject = isJsonObject(value);
  const isEmpty = isObject && Object.keys(value).length === 0;
  if (isEmpty && !walk.extension) return;
  if (
    !isObject ||
    isEmpty ||
    (walk.tokenTree && Object.hasOwn(value, "$value"))
  ) {
    leaves.set(pointer, value);
    return;
  }
  for (const [key, child] of Object.entries(value)) {
    addLeaves(leaves, `${pointer}/${escaped(key)}`, child, {
      tokenTree: walk.tokenTree && !key.startsWith("$"),
      extension: walk.extension || key === EXTENSIONS,
    });
  }
}

export function designLeaves(document: DesignDocument): DesignLeaves {
  const leaves = new Map<string, DesignJson>();
  for (const [key, value] of Object.entries(document.theme)) {
    addLeaves(leaves, `/theme/${escaped(key)}`, value, {
      tokenTree: false,
      extension: key === EXTENSIONS,
    });
  }
  for (const file of TOKEN_FILES) {
    for (const [key, value] of Object.entries(document.tokens[file])) {
      addLeaves(leaves, `/tokens/${file}/${escaped(key)}`, value, {
        tokenTree: !key.startsWith("$"),
        extension: key === EXTENSIONS,
      });
    }
  }
  if (document.vision !== undefined) leaves.set("/vision", document.vision);
  return leaves;
}

function setAt(
  target: DesignJsonObject,
  keys: readonly string[],
  value: DesignJson,
): void {
  const [key, ...rest] = keys;
  if (key === undefined) return;
  if (rest.length === 0) {
    target[key] = value;
    return;
  }
  const child = target[key];
  const branch: DesignJsonObject = isJsonObject(child) ? child : {};
  target[key] = branch;
  setAt(branch, rest, value);
}

export function documentOf(leaves: DesignLeaves): DesignDocument {
  const theme: DesignJsonObject = {};
  const tokens: Record<DesignTokenFile, DesignJsonObject> = {
    base: {},
    light: {},
    dark: {},
  };
  const document: DesignDocument = { theme, tokens };
  const sorted = [...leaves].sort(([a], [b]) => a.length - b.length);
  for (const [pointer, value] of sorted) {
    const [root, ...keys] = pointer.slice(1).split("/").map(unescaped);
    const vision = VISION.safeParse(value);
    if (root === "vision" && vision.success) {
      document.vision = vision.data;
    } else if (root === "theme") {
      setAt(theme, keys, value);
    } else if (root === "tokens") {
      const [file, ...path] = keys;
      const tree = TOKEN_FILES.find((name) => name === file);
      if (tree !== undefined) setAt(tokens[tree], path, value);
    }
  }
  return document;
}

/** The pointers whose value differs between two sets of leaves. */
export function changedPointers(
  from: DesignLeaves,
  to: DesignLeaves,
): string[] {
  const pointers = new Set([...from.keys(), ...to.keys()]);
  return [...pointers]
    .filter((pointer) => !isDeepStrictEqual(from.get(pointer), to.get(pointer)))
    .sort();
}

/** Whether `pointer` is `root` or lies under it. */
export function isWithin(pointer: string, root: string): boolean {
  return pointer === root || pointer.startsWith(`${root}/`);
}

/**
 * The value at `pointer`: the leaf there, or the object its leaves below
 * make up, or `null` where the leaves set nothing there.
 */
export function subtreeValue(
  leaves: DesignLeaves,
  pointer: string,
): DesignJson {
  const exact = leaves.get(pointer);
  if (exact !== undefined) return exact;
  const below = [...leaves].filter(([key]) => key.startsWith(`${pointer}/`));
  if (below.length === 0) return null;
  const tree: DesignJsonObject = {};
  for (const [key, value] of below) {
    setAt(
      tree,
      key
        .slice(pointer.length + 1)
        .split("/")
        .map(unescaped),
      value,
    );
  }
  return tree;
}

/** `into` with every leaf at or under `root` taken from `from` instead. */
export function withSubtree(
  into: DesignLeaves,
  from: DesignLeaves,
  root: string,
): Map<string, DesignJson> {
  const leaves = new Map(
    [...into].filter(([pointer]) => !isWithin(pointer, root)),
  );
  for (const [pointer, value] of from) {
    if (isWithin(pointer, root)) leaves.set(pointer, value);
  }
  return leaves;
}

/** `leaves` with `project`'s side at each of `pointers`, everything under each included. */
export function withProjectSides(
  leaves: DesignLeaves,
  project: DesignLeaves,
  pointers: readonly string[],
): DesignLeaves {
  return pointers.reduce<DesignLeaves>(
    (sides, pointer) => withSubtree(sides, project, pointer),
    leaves,
  );
}

export interface Rebased {
  leaves: DesignLeaves;
  /** Where both sides changed, differently, the outer pointer of each: the draft's side is kept under it. */
  overlaps: string[];
  /** Every outer pointer where both sides changed, the same way or not: the draft's whole side stands under each. */
  roots: string[];
}

/** The outer pointer of each pair of related changes, `draft`'s and `project`'s, with no pointer under another kept. */
function overlapRoots(
  draftChanges: readonly string[],
  projectChanges: readonly string[],
): string[] {
  const roots = new Set<string>();
  for (const changed of draftChanges) {
    for (const moved of projectChanges) {
      if (isWithin(changed, moved)) roots.add(moved);
      else if (isWithin(moved, changed)) roots.add(changed);
    }
  }
  return [...roots].filter(
    (root) =>
      ![...roots].some((other) => other !== root && isWithin(root, other)),
  );
}

/**
 * The draft's changes since `base` laid over `project`: a value the draft
 * left as it was at `base` follows `project`, and one the draft changed keeps
 * the draft's. Where `project` changed the same value, one above it or one
 * under it, to something else, the overlap is named at the outer pointer and
 * the draft keeps its whole side under it.
 */
export function rebase(
  base: DesignLeaves,
  project: DesignLeaves,
  draft: DesignLeaves,
): Rebased {
  const draftChanges = changedPointers(base, draft);
  const roots = overlapRoots(draftChanges, changedPointers(base, project));
  let leaves = new Map(project);
  for (const pointer of draftChanges) {
    if (roots.some((root) => isWithin(pointer, root))) continue;
    const value = draft.get(pointer);
    if (value === undefined) leaves.delete(pointer);
    else leaves.set(pointer, value);
  }
  for (const root of roots) leaves = withSubtree(leaves, draft, root);
  const overlaps = roots.filter(
    (root) =>
      !isDeepStrictEqual(
        subtreeValue(project, root),
        subtreeValue(draft, root),
      ),
  );
  return { leaves, overlaps, roots };
}

/**
 * Each value of `rebased` an apply needs a side for, so that `design/`'s
 * side on all of them gives back every change `design/` made: the overlaps,
 * and when the merge does not compile, every other change of the draft too.
 */
export function namedOverlaps(
  base: DesignLeaves,
  draft: DesignLeaves,
  rebased: Rebased,
  compiles: boolean,
): string[] {
  if (compiles) return rebased.overlaps;
  const outside = changedPointers(base, draft).filter(
    (pointer) => !rebased.roots.some((root) => isWithin(pointer, root)),
  );
  return [...rebased.overlaps, ...outside];
}

export function overlapOf(
  pointer: string,
  base: DesignJson,
  project: DesignLeaves,
  draft: DesignLeaves,
): DesignOverlap {
  return {
    pointer,
    base,
    project: subtreeValue(project, pointer),
    draft: subtreeValue(draft, pointer),
  };
}
