import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const LIGHT_TOKENS = new URL(
  "../../../dms-design/dms-default/tokens/light.tokens.json",
  import.meta.url,
);

/**
 * @param {unknown} value
 * @returns {value is Record<string, unknown>} Whether `value` is an object.
 */
function isRecord(value) {
  return typeof value === "object" && value !== null;
}

/**
 * @param {unknown} value
 * @returns {Record<string, unknown>} `value`, which must be an object.
 */
function record(value) {
  assert.ok(isRecord(value), "an object of the light tokens");
  return value;
}

/**
 * @param {unknown} dimension A design token's dimension, `{ "value": 1, "unit": "px" }`.
 * @returns {number} Its px.
 */
function pixelsOf(dimension) {
  const { value, unit } = record(dimension);
  assert.equal(unit, "px", "a shadow dimension in px");
  assert.ok(Number.isFinite(value), "a shadow dimension with a number");
  return Number(value);
}

/**
 * @returns {Record<string, { inset: boolean, x: number, y: number, blur: number, spread: number }[]>} The layers of each `shadow.*` token of the DMS default in light, colours left out, by step name.
 */
export function dmsDefaultLightShadows() {
  /** @type {unknown} */
  const tokens = JSON.parse(readFileSync(LIGHT_TOKENS, "utf8"));
  return Object.fromEntries(
    Object.entries(record(record(tokens).shadow))
      .filter(([name]) => !name.startsWith("$"))
      .map(([name, token]) => {
        const { $value: value } = record(token);
        const layers = Array.isArray(value) ? value : [value];
        return [
          name,
          layers.map((layer) => {
            const { inset, offsetX, offsetY, blur, spread } = record(layer);
            return {
              inset: inset === true,
              x: pixelsOf(offsetX),
              y: pixelsOf(offsetY),
              blur: pixelsOf(blur),
              spread: pixelsOf(spread),
            };
          }),
        ];
      }),
  );
}
