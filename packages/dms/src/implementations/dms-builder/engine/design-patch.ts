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

function merge(
  target: DesignJson | undefined,
  patch: DesignJson,
  tokenTree: boolean,
): DesignJson {
  if (!isJsonObject(patch)) return patch;
  const replacesToken = tokenTree && Object.hasOwn(patch, TOKEN_VALUE);
  const base = isJsonObject(target) && !replacesToken ? target : {};
  const merged = new Map(Object.entries(base));
  for (const [key, value] of Object.entries(patch)) {
    if (value === null) {
      merged.delete(key);
    } else {
      merged.set(
        key,
        merge(merged.get(key), value, tokenTree && isTreeName(key)),
      );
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
 * a token of the patch, an object holding `$value`, replaces the token whole:
 * a color's `$value` object never keeps a component of the one it replaces.
 */
export function mergeTokens(
  target: DesignJsonObject,
  patch: DesignJsonObject,
): DesignJsonObject {
  const merged = merge(target, patch, true);
  return isJsonObject(merged) ? merged : {};
}
