import type {
  DesignJson,
  DesignJsonObject,
} from "@antelopejs/interface-dms-builder";
import { isJsonObject } from "./design-layout";

const TOKEN_VALUE = "$value";

/** What makes a node more than an empty group; the compile refuses all but `$value` by name. */
const CONTENT_PROPERTIES = [TOKEN_VALUE, "$root", "$ref", "$extends"];

function isTreeName(key: string): boolean {
  return !key.startsWith("$");
}

function isEmptyGroup(node: DesignJson): boolean {
  return (
    isJsonObject(node) &&
    !Object.keys(node).some(
      (key) => isTreeName(key) || CONTENT_PROPERTIES.includes(key),
    )
  );
}

function merge(
  target: DesignJson | undefined,
  patch: DesignJson,
  tokenTree: boolean,
): DesignJson {
  if (!isJsonObject(patch)) return patch;
  const merged = new Map(Object.entries(isJsonObject(target) ? target : {}));
  for (const [key, value] of Object.entries(patch)) {
    if (value === null) {
      merged.delete(key);
    } else if (tokenTree && key === TOKEN_VALUE) {
      merged.set(key, value);
    } else if (tokenTree && isTreeName(key)) {
      const child = merge(merged.get(key), value, true);
      if (isEmptyGroup(child)) merged.delete(key);
      else merged.set(key, child);
    } else {
      merged.set(key, merge(merged.get(key), value, false));
    }
  }
  return Object.fromEntries(merged);
}

export function applyMergePatch(
  target: DesignJsonObject,
  patch: DesignJsonObject,
): DesignJsonObject {
  const merged = merge(target, patch, false);
  return isJsonObject(merged) ? merged : {};
}

export function mergeTokens(
  target: DesignJsonObject,
  patch: DesignJsonObject,
): DesignJsonObject {
  const merged = merge(target, patch, true);
  return isJsonObject(merged) ? merged : {};
}
