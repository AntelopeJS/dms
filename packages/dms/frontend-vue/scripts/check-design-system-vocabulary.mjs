import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { z } from "zod";
import {
  ATOM_CONTROLS,
  DESIGN_IMAGE_VARIABLES,
  DESIGN_VARIABLES,
  RADIUS_STEPS_BY_USE,
  REM_PX,
  ROLE_OF_PALETTE,
} from "@antelopejs/dms-eslint-plugin/vocabulary";
import { atomComponents } from "./check-atoms.mjs";
import {
  computeDesignVariables,
  computeImageVariables,
  designVariablesDrift,
} from "./design-variables.mjs";

/**
 * @typedef {object} VocabularySources
 * @property {string} [defaultTheme] The DMS default design's `theme.json`.
 * @property {string} [defaultFormulas] The DMS default design's `dms-formulas.ts`.
 */

const UI_RADIUS =
  /--ui-radius["']?:\s*["']?calc\(([\d.]+)rem\s*\/\s*([\d.]+)\)/;

const DESIGN_THEME = z.object({ roles: z.record(z.string(), z.string()) });

const LINT_ROLES = [...new Set(Object.values(ROLE_OF_PALETTE))].sort();

/**
 * @param {string | undefined} defaultFormulas
 * @returns {string[]} Each declared radius the lint does not measure steps at.
 */
function radiusDrift(defaultFormulas) {
  const lintRadius = Object.fromEntries(RADIUS_STEPS_BY_USE).sm;
  const match =
    defaultFormulas === undefined ? null : UI_RADIUS.exec(defaultFormulas);
  if (!match)
    return [
      "the DMS default design does not declare --ui-radius as calc(<rem> / <n>)",
    ];
  const px = (REM_PX * Number(match[1])) / Number(match[2]);
  return px === lintRadius
    ? []
    : [
        `the DMS default design declares --ui-radius at ${px}px, the lint measures radius steps at ${lintRadius}px`,
      ];
}

/**
 * @param {Record<string, string>} roles
 * @returns {string[]} Each role the source and the lint disagree on.
 */
function roleDrift(roles) {
  const missing = LINT_ROLES.filter((role) => !Object.hasOwn(roles, role)).map(
    (role) => `the DMS default design has no ${role} role, the lint names it`,
  );
  const misfiled = Object.entries(roles)
    .filter(([role, palette]) => ROLE_OF_PALETTE[palette] !== role)
    .map(
      ([role, palette]) =>
        `the DMS default design points the ${role} role at ${palette}, the lint files ${palette} under ${ROLE_OF_PALETTE[palette] ?? "no role"}`,
    );
  return [...missing, ...misfiled];
}

/**
 * @param {VocabularySources} sources
 * @returns {string[]} Where the lint's role and radius vocabulary drifts from the DMS design.
 */
export function designSystemVocabularyDrift(sources) {
  const roles =
    sources.defaultTheme === undefined
      ? undefined
      : DESIGN_THEME.parse(JSON.parse(sources.defaultTheme)).roles;
  return [
    ...(roles === undefined
      ? ["the DMS default design does not declare the roles"]
      : roleDrift(roles)),
    ...radiusDrift(sources.defaultFormulas),
  ];
}

/**
 * @param {ReadonlyMap<string, readonly string[]>} atoms The components of each atom of `DMS_ATOMS`, by key.
 * @returns {string[]} Each atom or component the lint's `no-raw-control` accepts and `DMS_ATOMS` lacks.
 */
export function atomControlsDrift(atoms) {
  return Object.entries(ATOM_CONTROLS).flatMap(([key, { component }]) => {
    const components = atoms.get(key);
    if (!components)
      return [`ATOM_CONTROLS names the atom ${key}, which DMS_ATOMS lacks`];
    return components.includes(component)
      ? []
      : [
          `ATOM_CONTROLS names ${component} for the atom ${key}, which DMS_ATOMS does not list there`,
        ];
  });
}

/** @param {URL} file */
const readIfPresent = (file) =>
  existsSync(file) ? readFileSync(file, "utf8") : undefined;

const LAYERS = new URL("../layers/", import.meta.url);
const DMS_DESIGN = new URL("../../../dms-design/", import.meta.url);

export async function assertDesignSystemVocabulary() {
  assert.deepEqual(
    [
      ...designSystemVocabularyDrift({
        defaultTheme: readIfPresent(
          new URL("dms-default/theme.json", DMS_DESIGN),
        ),
        defaultFormulas: readIfPresent(
          new URL("src/dms-formulas.ts", DMS_DESIGN),
        ),
      }),
      ...designVariablesDrift(DESIGN_VARIABLES, await computeDesignVariables()),
      ...designVariablesDrift(
        DESIGN_IMAGE_VARIABLES,
        await computeImageVariables(),
        "design-image-variables.json",
      ),
      ...atomControlsDrift(
        atomComponents(
          readFileSync(
            new URL("dms-ui/app/build/atoms/atoms.ts", LAYERS),
            "utf8",
          ),
        ),
      ),
    ],
    [],
  );
}
