import assert from "node:assert/strict";
import { declarationDebts } from "../src/debt.mjs";
import {
  DESIGN_VARIABLES,
  LEADING_STEPS,
  RADIUS_STEPS_BY_USE,
  TEXT_STEPS_BY_USE,
  TRACKING_STEPS,
  WEIGHT_STEPS_BY_USE,
} from "../src/vocabulary.mjs";

/** The declaration that each step of a scale is the closest to, so the message names it. */
const DECLARATIONS = [
  ...TEXT_STEPS_BY_USE.map(([, size]) => ["font-size", `${size}px`]),
  ...WEIGHT_STEPS_BY_USE.map(([, weight]) => ["font-weight", String(weight)]),
  ...LEADING_STEPS.map(([, ratio]) => ["line-height", String(ratio)]),
  ...TRACKING_STEPS.map(([, spacing]) => ["letter-spacing", `${spacing}em`]),
  ...RADIUS_STEPS_BY_USE.map(([, size]) => ["border-radius", `${size}px`]),
  ["border-radius", "50%"],
  ["border-width", "1px"],
  ["border-width", "2px"],
  ["font", "italic 450 9.5px/1.3 var(--font-mono)"],
  ["box-shadow", "0 1px 2px #000"],
  ["text-shadow", "0 1px 2px #000"],
  ["box-shadow", "0 0 0 3px red"],
];

const variables = new Set(
  DECLARATIONS.flatMap(([property, value]) =>
    declarationDebts(property, value).flatMap(({ message }) =>
      [...message.matchAll(/var\((--[\w-]+)\)/g)].map((match) => match[1]),
    ),
  ),
);

const shipped = new Set(DESIGN_VARIABLES);
const missing = [...variables].filter((name) => !shipped.has(name));

assert.ok(
  variables.size > 20,
  "the CSS messages must offer variables to check",
);
assert.deepEqual(
  missing,
  [],
  "every variable a CSS message offers is a variable of the design",
);
