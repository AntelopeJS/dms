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
 * names, since a merge patch replaces each whole.
 */
export type DesignLeaves = ReadonlyMap<string, DesignJson>;

function escaped(key: string): string {
  return key.replaceAll("~", "~0").replaceAll("/", "~1");
}

function unescaped(token: string): string {
  return token.replaceAll("~1", "/").replaceAll("~0", "~");
}

function addLeaves(
  leaves: Map<string, DesignJson>,
  pointer: string,
  value: DesignJson,
  tokenTree: boolean,
): void {
  const isBranch =
    isJsonObject(value) &&
    Object.keys(value).length > 0 &&
    !(tokenTree && Object.hasOwn(value, "$value"));
  if (!isBranch) {
    leaves.set(pointer, value);
    return;
  }
  for (const [key, child] of Object.entries(value)) {
    addLeaves(
      leaves,
      `${pointer}/${escaped(key)}`,
      child,
      tokenTree && !key.startsWith("$"),
    );
  }
}

export function designLeaves(document: DesignDocument): DesignLeaves {
  const leaves = new Map<string, DesignJson>();
  for (const [key, value] of Object.entries(document.theme)) {
    addLeaves(leaves, `/theme/${escaped(key)}`, value, false);
  }
  for (const file of TOKEN_FILES) {
    for (const [key, value] of Object.entries(document.tokens[file])) {
      addLeaves(
        leaves,
        `/tokens/${file}/${escaped(key)}`,
        value,
        !key.startsWith("$"),
      );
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

/** A pointer's value, `null` where the leaves do not set it. */
export function leafValue(leaves: DesignLeaves, pointer: string): DesignJson {
  return leaves.get(pointer) ?? null;
}

export interface Rebased {
  leaves: DesignLeaves;
  /** The pointers both sides changed, differently: the draft's value is kept. */
  overlaps: string[];
}

/**
 * The draft's changes since `base` laid over `project`: a value the draft
 * left as it was at `base` follows `project`, and one the draft changed keeps
 * the draft's, an overlap when `project` changed it too, to something else.
 */
export function rebase(
  base: DesignLeaves,
  project: DesignLeaves,
  draft: DesignLeaves,
): Rebased {
  const leaves = new Map(project);
  const overlaps: string[] = [];
  for (const pointer of changedPointers(base, draft)) {
    const value = draft.get(pointer);
    if (value === undefined) leaves.delete(pointer);
    else leaves.set(pointer, value);
    const projectChanged = !isDeepStrictEqual(
      base.get(pointer),
      project.get(pointer),
    );
    if (projectChanged && !isDeepStrictEqual(project.get(pointer), value)) {
      overlaps.push(pointer);
    }
  }
  return { leaves, overlaps };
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
    project: leafValue(project, pointer),
    draft: leafValue(draft, pointer),
  };
}
