import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const DMS_FORMULAS = new URL(
  "../../../dms-design/src/dms-formulas.ts",
  import.meta.url,
);

/**
 * @returns {Record<string, number>} The width in pixels of each halo token that the base formulas of the DMS default declare, by variable name.
 */
export function dmsDefaultHalos() {
  const source = readFileSync(DMS_FORMULAS, "utf8");
  const base =
    /const DMS_FORMULAS: Formulas = \{\s*base: \{(?<body>[\s\S]*?)\n {2}\},/u.exec(
      source,
    )?.groups?.body;
  assert.ok(base, "the base formulas of the DMS default");
  /** @type {Record<string, number>} */
  const widths = {};
  for (const match of base.matchAll(
    /"(?<name>--shadow-halo(?:-[a-z]+)?)":\s*"0 0 0 (?<width>\d+)px color-mix\(in srgb, currentColor 15%, transparent\)"/gu,
  )) {
    widths[match.groups?.name ?? ""] = Number(match.groups?.width);
  }
  return widths;
}
