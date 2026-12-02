import type {
  DesignJson,
  DesignJsonObject,
} from "@antelopejs/interface-dms-builder";
import { isJsonObject } from "./design-layout";

const TOKEN_VALUE = "$value";

/**
 * Whether a key of a token tree names a token or a group, rather than one of
 * their `$` properties.
 */
function isTreeName(key: string): boolean {
  return !key.startsWith("$");
}

/** Whether a node of a token tree is a group with no token nor group left in it. */
function isEmptyGroup(node: DesignJson): boolean {
  return (
    isJsonObject(node) &&
    !Object.hasOwn(node, TOKEN_VALUE) &&
    !Object.keys(node).some(isTreeName)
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

/**
 * `patch` merged into `target` as a JSON merge patch (RFC 7386): an object
 * merges key by key, `null` removes a key, and any other value replaces it.
 */
export function mergeObject(
  target: DesignJsonObject,
  patch: DesignJsonObject,
): DesignJsonObject {
  const merged = merge(target, patch, false);
  return isJsonObject(merged) ? merged : {};
}

/**
 * `patch` merged into a DTCG token tree like {@link mergeObject}, except that
 * a token's `$value` replaces the one before whole, so a color never keeps a
 * component of the color it replaces, and that a group the patch leaves
 * without a token or a group goes away.
 */
export function mergeTokens(
  target: DesignJsonObject,
  patch: DesignJsonObject,
): DesignJsonObject {
  const merged = merge(target, patch, true);
  return isJsonObject(merged) ? merged : {};
}
