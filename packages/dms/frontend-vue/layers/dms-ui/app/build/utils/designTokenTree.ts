import type { DesignJson, DesignJsonObject } from "./designSystem";

/** `value` at the dotted `path`, as nested groups of a token file. */
export function atPath(path: string, value: DesignJson): DesignJsonObject {
  const [key = "", ...rest] = path.split(".");
  return { [key]: rest.length === 0 ? value : atPath(rest.join("."), value) };
}

export function isObject(
  value: DesignJson | undefined,
): value is DesignJsonObject {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Merges `extra` into `into`, group by group, as two merge patches of one write. */
export function merged(
  into: DesignJsonObject,
  extra: DesignJsonObject,
): DesignJsonObject {
  const result: DesignJsonObject = { ...into };
  for (const [key, value] of Object.entries(extra)) {
    const current = result[key];
    result[key] =
      isObject(current) && isObject(value) ? merged(current, value) : value;
  }
  return result;
}

export function tokensAt(
  entries: readonly [string, DesignJson][],
): DesignJsonObject {
  return entries.reduce<DesignJsonObject>(
    (all, [path, value]) => merged(all, atPath(path, value)),
    {},
  );
}
