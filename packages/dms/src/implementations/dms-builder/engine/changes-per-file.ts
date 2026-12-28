import fs from "node:fs";
import type { FileChange } from "@antelopejs/interface-dms-builder";
import { applyPatch, parsePatch, reversePatch } from "diff";
import { diffText } from "./writable";

const BYTE_ORDER_MARK = /^\uFEFF/;

/** The text a file held before `steps`, undone from what it holds now; undefined when the file is no longer what they left. */
function textBefore(steps: FileChange[], now: string): string | undefined {
  let text = now;
  for (const { diff } of [...steps].reverse()) {
    const [patch] = parsePatch(diff);
    const before =
      patch &&
      applyPatch(text, reversePatch(patch), { autoConvertLineEndings: false });
    if (before === false) {
      return undefined;
    }
    text = before ?? text;
  }
  return text;
}

/** One change for the `steps` that wrote one file, in order; none for a file they created then deleted. */
function merged(steps: FileChange[]): FileChange[] {
  const first = steps[0];
  const last = steps.at(-1);
  if (!first || !last || first === last) {
    return steps;
  }
  if (last.kind === "delete") {
    return first.kind === "create" ? [] : [last];
  }
  const now = fs.readFileSync(last.path, "utf8").replace(BYTE_ORDER_MARK, "");
  const before = first.kind === "create" ? "" : textBefore(steps, now);
  return before === undefined
    ? steps
    : [{ path: last.path, kind: first.kind, diff: diffText(before, now) }];
}

/**
 * The changes of an operation made of several writes, as one entry per file, in the order the
 * files were first written. Call it once the last write is on the disk.
 */
export function changesPerFile(changes: FileChange[]): FileChange[] {
  const steps = new Map<string, FileChange[]>();
  for (const change of changes) {
    steps.set(change.path, [...(steps.get(change.path) ?? []), change]);
  }
  return [...steps.values()].flatMap(merged);
}
