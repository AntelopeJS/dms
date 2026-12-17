import assert from "node:assert/strict";
import test from "node:test";
import {
  compileDesign,
  dmsDefaultDesign,
  SKETCH_ALIASES,
} from "../dist/index.js";
import { blockOf, tokensDesign } from "./helpers/designs.mjs";
import { layoutDeclarations, layoutFindings } from "./helpers/layout.mjs";

const ICON_ASSET =
  "the shape of the warning icon the field error line masks in its own ink: an asset, not a design value";

/** @type {Readonly<Record<`--${string}`, string>>} */
const KEPT_IN_LAYOUT = { "--dms-icon-warning-circle": ICON_ASSET };

await test("the layout's stylesheets declare no value of the design system: each variable they declare stays in the layout with why, and the DMS default compiles none of them; a stylesheet that declares a design value again fails it", () => {
  assert.deepEqual(
    layoutFindings(layoutDeclarations(), dmsDefaultDesign(), KEPT_IN_LAYOUT),
    [],
  );
});

await test("a design value declared in a stylesheet, an unclassified variable or a stale reason is one finding that names it; a check that reads only the variables it knows passes these", () => {
  const dms = dmsDefaultDesign();
  const declarations = layoutDeclarations();
  /** @type {{ declarations: import("./helpers/layout.mjs").Declaration[], finding: string }[]} */
  const cases = [
    {
      declarations: [
        ...declarations,
        { file: "main.css", block: "light", variable: "--ui-bg" },
      ],
      finding:
        "main.css light --ui-bg: the DMS default compiles it, so the stylesheet declares a design value a second time",
    },
    {
      declarations: [
        ...declarations,
        {
          file: "main.css",
          block: "outside .dms-card",
          variable: "--dms-card-gap",
        },
      ],
      finding:
        "main.css outside .dms-card --dms-card-gap: hold it in a token of the DMS default, or keep it in the layout with why",
    },
    {
      declarations: [
        ...declarations,
        {
          file: "main.css",
          block: "outside .dms-sidebar",
          variable: "--ui-text-muted",
          value: "#a9c9bb",
        },
      ],
      finding:
        "main.css outside .dms-sidebar --ui-text-muted: the DMS default compiles it, so the stylesheet declares a design value a second time",
    },
    {
      declarations: [
        ...declarations,
        {
          file: "main.css",
          block: "outside .dms-card",
          variable: "--ui-text-muted",
          value: "var(--dms-sidebar-text-muted)",
        },
      ],
      finding:
        "main.css outside .dms-card --ui-text-muted: the DMS default compiles it, so the stylesheet declares a design value a second time",
    },
    {
      declarations: declarations.filter(
        ({ variable }) => variable !== "--dms-icon-warning-circle",
      ),
      finding: `--dms-icon-warning-circle: kept in the layout (${ICON_ASSET}) but no stylesheet declares it`,
    },
  ];
  for (const { declarations: stylesheets, finding } of cases) {
    assert.deepEqual(layoutFindings(stylesheets, dms, KEPT_IN_LAYOUT), [
      finding,
    ]);
  }
});

await test("a project points the assistant at another role and the assistant formulas follow it, with no formula of its own; formulas that name secondary themselves fail it", () => {
  const dms = dmsDefaultDesign();
  const project = tokensDesign({
    theme: { inputRoles: { assistant: "success" } },
  });
  const css = compileDesign([...dms.sources, project], dms).css;
  for (const [selector, step] of [
    [":root", "600"],
    [".dark", "400"],
  ]) {
    const assistant = [...blockOf(css, selector)].filter(([variable]) =>
      variable.startsWith("--dms-assistant-"),
    );
    assert.equal(assistant.length, 3);
    for (const [variable, value] of assistant) {
      assert.match(
        value,
        new RegExp(`var\\(--ui-color-success-${step}\\)`, "u"),
        variable,
      );
    }
  }
});

await test("the DMS default points each role at the palette the dashboard took from its app config before the design system; a role that drifts from it fails it", () => {
  const dms = dmsDefaultDesign();
  assert.deepEqual(compileDesign(dms.sources, dms).uiColors, {
    primary: "dms",
    secondary: "violet",
    success: "emerald",
    info: "cyan",
    warning: "amber",
    error: "red",
    neutral: "neutral",
  });
});

await test("each --sketch-* alias stands for a public variable of the DMS default; an alias whose variable is internal or renamed fails it", () => {
  const dms = dmsDefaultDesign();
  const names = new Set(
    compileDesign(dms.sources, dms).publicVariables.map(({ name }) => name),
  );
  assert.deepEqual(
    [...SKETCH_ALIASES].filter(([, name]) => !names.has(name)),
    [],
  );
});
