import assert from "node:assert/strict";
import { declarationDebt } from "../src/debt.mjs";
import {
  DESIGN_VARIABLES,
  LEADING_STEPS,
  RADIUS_STEPS_BY_USE,
  TEXT_STEPS_BY_USE,
  TRACKING_STEPS,
  WEIGHT_STEPS_BY_USE,
} from "../src/vocabulary.mjs";

/**
 * The shadow tokens that design/ gains with the design tokens, which the
 * shipped list holds once `pnpm --dir packages/dms/frontend-vue run
 * design-variables` rewrites it from them.
 */
const PENDING = new Set([
  "--shadow-halo",
  "--shadow-glow",
  "--shadow-edge",
  "--shadow-edge-end",
]);

/** The declaration that each step of a scale is the closest to, so the message names it. */
const DECLARATIONS = [
  ...TEXT_STEPS_BY_USE.map(([, size]) => ["font-size", `${size}px`]),
  ...WEIGHT_STEPS_BY_USE.map(([, weight]) => ["font-weight", String(weight)]),
  ...LEADING_STEPS.map(([, ratio]) => ["line-height", String(ratio)]),
  ...TRACKING_STEPS.map(([, spacing]) => ["letter-spacing", `${spacing}em`]),
  ...RADIUS_STEPS_BY_USE.map(([, size]) => ["border-radius", `${size}px`]),
  ["border-radius", "50%"],
  ["box-shadow", "0 1px 2px #000"],
  ["text-shadow", "0 1px 2px #000"],
  ["box-shadow", "0 0 0 3px red"],
];

const variables = new Set(
  DECLARATIONS.flatMap(([property, value]) =>
    [
      ...(declarationDebt(property, value)?.message.matchAll(
        /var\((--[\w-]+)\)/g,
      ) ?? []),
    ].map((match) => match[1]),
  ),
);

const shipped = new Set(DESIGN_VARIABLES);
const missing = [...variables].filter(
  (name) => !PENDING.has(name) && !shipped.has(name),
);

assert.ok(
  variables.size > 20,
  "the CSS messages must offer variables to check",
);
assert.deepEqual(
  missing,
  [],
  "every variable a CSS message offers is a variable of the design",
);
