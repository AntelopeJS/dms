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
 * @property {string} [mainCss] The DMS layout's `main.css`.
 * @property {string} [appConfig] The DMS layout's `app.config.ts`.
 * @property {string} [defaultTheme] The DMS default design's `theme.json`.
 * @property {string} [defaultFormulas] The DMS default design's `dms-formulas.ts`.
 */

const UI_RADIUS =
  /--ui-radius["']?:\s*["']?calc\(([\d.]+)rem\s*\/\s*([\d.]+)\)/;

const DESIGN_THEME = z.object({ roles: z.record(z.string(), z.string()) });

const LINT_ROLES = [...new Set(Object.values(ROLE_OF_PALETTE))].sort();

/**
 * @param {[name: string, text: string | undefined][]} sources
 * @returns {string[]} Each declared radius the lint does not measure steps at.
 */
function radiusDrift(sources) {
  const lintRadius = Object.fromEntries(RADIUS_STEPS_BY_USE).sm;
  const declared = sources.flatMap(([name, text]) => {
    const match = text === undefined ? null : UI_RADIUS.exec(text);
    return match
      ? [{ name, px: (REM_PX * Number(match[1])) / Number(match[2]) }]
      : [];
  });
  if (declared.length === 0)
    return [
      "no main.css or DMS default design declares --ui-radius as calc(<rem> / <n>)",
    ];
  return declared
    .filter(({ px }) => px !== lintRadius)
    .map(
      ({ name, px }) =>
        `${name} declares --ui-radius at ${px}px, the lint measures radius steps at ${lintRadius}px`,
    );
}

/**
 * @param {string} name
 * @param {Record<string, string>} roles
 * @returns {string[]} Each role the source and the lint disagree on.
 */
function roleDrift(name, roles) {
  const missing = LINT_ROLES.filter((role) => !Object.hasOwn(roles, role)).map(
    (role) => `${name} has no ${role} role, the lint names it`,
  );
  const misfiled = Object.entries(roles)
    .filter(([role, palette]) => ROLE_OF_PALETTE[palette] !== role)
    .map(
      ([role, palette]) =>
        `${name} points the ${role} role at ${palette}, the lint files ${palette} under ${ROLE_OF_PALETTE[palette] ?? "no role"}`,
    );
  return [...missing, ...misfiled];
}

/**
 * @param {string | undefined} appConfig
 * @returns {Record<string, string> | undefined} The roles `dmsColors()` declares, when the config has it.
 */
function dmsColorsRoles(appConfig) {
  const body = appConfig
    ? /function dmsColors\(\)[^{]*\{\s*return \{([^}]*)\}/.exec(appConfig)
    : null;
  if (!body) return undefined;
  return Object.fromEntries(
    [...body[1].matchAll(/(\w+): "([\w-]+)"/g)].map(([, role, palette]) => [
      role,
      palette,
    ]),
  );
}

/**
 * @param {VocabularySources} sources
 * @returns {string[]} Where the lint's role and radius vocabulary drifts from the DMS design.
 */
export function designSystemVocabularyDrift(sources) {
  /** @type {[string, Record<string, string> | undefined][]} */
  const roleSources = [
    ["dmsColors()", dmsColorsRoles(sources.appConfig)],
    [
      "the DMS default design",
      sources.defaultTheme === undefined
        ? undefined
        : DESIGN_THEME.parse(JSON.parse(sources.defaultTheme)).roles,
    ],
  ];
  return [
    ...(roleSources.every(([, roles]) => roles === undefined)
      ? ["no dmsColors() or DMS default design declares the roles"]
      : roleSources.flatMap(([name, roles]) =>
          roles ? roleDrift(name, roles) : [],
        )),
    ...radiusDrift([
      ["main.css", sources.mainCss],
      ["the DMS default design", sources.defaultFormulas],
    ]),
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
const LAYOUT = new URL("../layers/dms-layout/app/", import.meta.url);
const DMS_DESIGN = new URL("../../../dms-design/", import.meta.url);

export async function assertDesignSystemVocabulary() {
  assert.deepEqual(
    [
      ...designSystemVocabularyDrift({
        mainCss: readIfPresent(new URL("assets/css/main.css", LAYOUT)),
        appConfig: readIfPresent(new URL("app.config.ts", LAYOUT)),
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
