import assert from "node:assert/strict";
import {
  atomControlsDrift,
  designSystemVocabularyDrift,
} from "./check-design-system-vocabulary.mjs";
import {
  REWRITE_COMMAND,
  declaredNames,
  designVariablesDrift,
} from "./design-variables.mjs";

const MAIN_CSS = ":root {\n  --ui-radius: calc(0.5rem / 1.5);\n}\n";

const DMS_COLORS = `function dmsColors(): DmsUiColors {
  return {
    primary: "dms",
    secondary: "violet",
    neutral: "neutral",
    success: "emerald",
    warning: "amber",
    error: "red",
    info: "cyan",
  };
}`;

const DESIGN_ROLES = {
  primary: "dms",
  secondary: "violet",
  success: "emerald",
  info: "cyan",
  warning: "amber",
  error: "red",
  neutral: "neutral",
};

/** @param {Record<string, string>} roles */
const theme = (roles) =>
  JSON.stringify({ resolver: "tokens/design.resolver.json", roles });

/** @param {string} radius */
const dmsDefault = (radius) =>
  `const FORMULAS = {\n  light: {\n    "--ui-radius": "${radius}",\n  },\n};`;

const DESIGN_APP_CONFIG =
  "export default { ui: { colors: designUiColors(design) } };";

assert.deepEqual(
  designSystemVocabularyDrift({ mainCss: MAIN_CSS, appConfig: DMS_COLORS }),
  [],
  "the layout that declares its roles in dmsColors() and its radius in main.css matches",
);

assert.deepEqual(
  designSystemVocabularyDrift({
    mainCss: ":root {}\n",
    appConfig: DESIGN_APP_CONFIG,
    defaultTheme: theme(DESIGN_ROLES),
    defaultFormulas: dmsDefault("calc(0.5rem / 1.5)"),
  }),
  [],
  "the layout whose roles and radius come from the DMS default design matches",
);

assert.match(
  designSystemVocabularyDrift({
    appConfig: DESIGN_APP_CONFIG,
    defaultTheme: theme({ ...DESIGN_ROLES, secondary: "teal" }),
    defaultFormulas: dmsDefault("calc(0.5rem / 1.5)"),
  }).join("\n"),
  /secondary.*teal/,
  "a role the design points at a palette the lint files under another role drifts",
);

assert.match(
  designSystemVocabularyDrift({
    appConfig: DMS_COLORS.replace('info: "cyan"', 'info: "lime"'),
    mainCss: MAIN_CSS,
  }).join("\n"),
  /info.*lime/,
  "a dmsColors() role on a palette the lint files under another role drifts",
);

assert.match(
  designSystemVocabularyDrift({
    defaultTheme: theme({ ...DESIGN_ROLES, accent: "orange" }),
    defaultFormulas: dmsDefault("calc(0.5rem / 1.5)"),
  }).join("\n"),
  /accent/,
  "a role the design adds that the lint does not name drifts",
);

const withoutInfo = Object.fromEntries(
  Object.entries(DESIGN_ROLES).filter(([role]) => role !== "info"),
);
assert.match(
  designSystemVocabularyDrift({
    defaultTheme: theme(withoutInfo),
    defaultFormulas: dmsDefault("calc(0.5rem / 1.5)"),
  }).join("\n"),
  /info/,
  "a role the lint names that the design drops drifts",
);

assert.match(
  designSystemVocabularyDrift({
    defaultTheme: theme(DESIGN_ROLES),
    defaultFormulas: dmsDefault("calc(0.75rem / 1.5)"),
  }).join("\n"),
  /--ui-radius/,
  "a design radius other than the one the lint measures steps at drifts",
);

assert.match(
  designSystemVocabularyDrift({
    mainCss: MAIN_CSS.replace("0.5rem", "0.625rem"),
    appConfig: DMS_COLORS,
  }).join("\n"),
  /--ui-radius/,
  "a main.css radius other than the one the lint measures steps at drifts",
);

assert.match(
  designSystemVocabularyDrift({
    mainCss: ":root {}\n",
    appConfig: DESIGN_APP_CONFIG,
  }).join("\n"),
  /roles[\s\S]*--ui-radius|--ui-radius[\s\S]*roles/,
  "a layout where no source declares the roles or the radius drifts instead of passing unchecked",
);

assert.deepEqual(
  declaredNames(
    ".a { --x: 1px; color: var(--y); --z:2 }\n@theme { --color-brand: red }",
  ),
  ["--x", "--z", "--color-brand"],
  "a custom property declared in a rule or a theme counts, one the stylesheet only reads does not",
);

assert.deepEqual(
  designVariablesDrift(["--a", "--tw-*"], ["--a", "--tw-*"]),
  [],
  "the shipped list that equals the workspace's does not drift",
);

assert.match(
  designVariablesDrift(["--a"], ["--a", "--shadow-halo"]).join("\n"),
  new RegExp(
    `missing --shadow-halo[\\s\\S]*${REWRITE_COMMAND.replaceAll("/", "\\/")}`,
  ),
  "a variable the workspace declares and the lint does not ship drifts, and the message names the command that rewrites the list",
);

assert.match(
  designVariablesDrift(["--a", "--old"], ["--a"]).join("\n"),
  /stale --old/,
  "a shipped variable the workspace no longer declares drifts",
);

const REGISTERED_ATOMS = new Map([
  ["rowButton", ["DmsRowButton"]],
  ["dropZone", ["DmsDropZone"]],
  ["radioRow", ["DmsRadioRow", "UOther"]],
  ["fieldRow", ["DmsFieldRow"]],
  ["gridTable", ["DmsGridTable"]],
]);

assert.deepEqual(
  atomControlsDrift(REGISTERED_ATOMS),
  [],
  "every atom and component the lint accepts a raw control for exists in DMS_ATOMS",
);

assert.match(
  atomControlsDrift(new Map([["rowButton", ["DmsRowButton"]]])).join("\n"),
  /dropZone[\s\S]*radioRow/,
  "an atom the lint accepts that DMS_ATOMS lacks drifts",
);

assert.match(
  atomControlsDrift(
    new Map([...REGISTERED_ATOMS, ["dropZone", ["DmsFileDrop"]]]),
  ).join("\n"),
  /DmsDropZone for the atom dropZone/,
  "a component the lint accepts that its atom does not list drifts",
);

console.log("PASS design-system lint vocabulary drift");
