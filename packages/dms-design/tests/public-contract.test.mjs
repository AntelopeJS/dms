import assert from "node:assert/strict";
import test from "node:test";
import { compileDesign } from "../dist/index.js";
import {
  blockOf,
  issuesOf,
  number,
  palette,
  srgb,
  tokensDesign,
} from "./helpers/designs.mjs";

/**
 * @param {object} metadata
 */
const dms = (metadata) => ({ "com.antelopejs.dms": metadata });

/**
 * @param {string} hex
 * @param {object} [metadata]
 */
const color = (hex, metadata) => {
  /** @type {Record<string, unknown>} */
  const token = { $type: "color", $value: srgb(hex) };
  if (metadata !== undefined) token["$extensions"] = dms(metadata);
  return token;
};

/**
 * @param {import("../dist/index.js").CompiledDesign} compiled
 * @returns {string[]}
 */
const publicNames = (compiled) =>
  compiled.publicVariables.map((variable) => variable.name);

/**
 * @param {string} css
 * @returns {string[]}
 */
const declaredNames = (css) =>
  [...css.matchAll(/^\s+(--[\w-]+):/gmu)].map((match) => match[1] ?? "");

await test("a public flag on a group reaches every token below it unless a nearer group or the token sets its own, and a token without one is internal; a reader that reads the flag on tokens only, or lets a group's flag win over a token's, fails it", () => {
  const compiled = compileDesign([
    tokensDesign({
      base: {
        ui: {
          $extensions: dms({ public: true }),
          bg: color("#ffffff"),
          "bg-hc": color("#fefefe", { public: false }),
          inner: {
            $extensions: dms({ public: false }),
            gap: number(1),
            kept: { ...number(2), $extensions: dms({ public: true }) },
          },
        },
        dms: {
          "sidebar-width": number(240),
          data: color("#1ba2af", { public: true }),
        },
      },
    }),
  ]);
  assert.deepEqual(publicNames(compiled), [
    "--dms-data",
    "--ui-bg",
    "--ui-inner-kept",
  ]);
});

await test("the public list names each variable with the token that sets it, its type and its description, else its nearest group's, the last source's description winning; a list of bare names, of the first source's text, or that drops a group's description fails it", () => {
  const dmsDefault = tokensDesign({
    base: {
      ui: {
        $description: "Surfaces and inks.",
        bg: {
          ...color("#ffffff", { public: true }),
          $description: "Cards.",
        },
        border: color("#e2e7ea", { public: true }),
      },
    },
  });
  const project = tokensDesign({
    base: { ui: { bg: { ...color("#fffaf0"), $description: "Paper." } } },
  });
  assert.deepEqual(compileDesign([dmsDefault, project]).publicVariables, [
    { name: "--ui-bg", token: "ui.bg", type: "color", description: "Paper." },
    {
      name: "--ui-border",
      token: "ui.border",
      type: "color",
      description: "Surfaces and inks.",
    },
  ]);
});

await test("a variable stays public when a later design system sets it without the flag or flags it internal, and a project's own flagged token joins the list; a list that follows only the winning token's flag fails it", () => {
  const dmsDefault = tokensDesign({
    base: { ui: { bg: color("#ffffff", { public: true }) } },
  });
  const project = tokensDesign({
    base: {
      ui: { bg: color("#fffaf0", { public: false }) },
      brand: {
        ink: color("#2a1006", { public: true }),
        paper: color("#fffaf0"),
      },
    },
  });
  assert.deepEqual(publicNames(compileDesign([dmsDefault, project])), [
    "--brand-ink",
    "--ui-bg",
  ]);
});

await test("the public formulas of the DMS layer join the list with their description, and with the token of a design system that replaces one; a list that drops formulas, or loses the token that pins one, fails it", () => {
  const layer = {
    formulas: {
      light: {
        "--dms-accent-tint": "color-mix(in srgb, var(--ink) 9%, transparent)",
        "--dms-glow": "0 0 4px var(--ink)",
      },
      dark: {
        "--dms-accent-tint": "color-mix(in srgb, var(--ink) 10%, transparent)",
      },
    },
    publicFormulas: { "--dms-accent-tint": "A translucent accent wash." },
  };
  const plain = compileDesign(
    [tokensDesign({ base: { ink: color("#204060") } })],
    layer,
  );
  assert.deepEqual(plain.publicVariables, [
    {
      name: "--dms-accent-tint",
      token: undefined,
      type: undefined,
      description: "A translucent accent wash.",
    },
  ]);
  const pinned = compileDesign(
    [
      tokensDesign({
        base: {
          ink: color("#204060"),
          dms: { "accent-tint": color("#e6eef6") },
        },
      }),
    ],
    layer,
  );
  assert.deepEqual(pinned.publicVariables, [
    {
      name: "--dms-accent-tint",
      token: "dms.accent-tint",
      type: "color",
      description: "A translucent accent wash.",
    },
  ]);
});

await test("a public formula that names no formula of the DMS layer is an issue; a compiler that lists a variable nothing declares fails it", () => {
  assert.deepEqual(
    issuesOf(() =>
      compileDesign([tokensDesign({})], {
        formulas: { light: { "--dms-accent": "#2dc1cf" } },
        publicFormulas: { "--dms-acent": "The accent." },
      }),
    ),
    [
      {
        path: "publicFormulas.--dms-acent",
        message: "names no formula of the DMS layer",
      },
    ],
  );
});

await test("a DMS extension with a value of the wrong kind, a key the DMS does not read, or a package it does not know is an issue at its token, while other vendors' keys are left alone; a reader that drops a misspelled public flag in silence fails it", () => {
  const issues = issuesOf(() =>
    compileDesign([
      tokensDesign({
        base: {
          a: color("#000000", { public: "yes" }),
          b: color("#000000", { pubic: true }),
          c: color("#000000", { declaredBy: "bootstrap" }),
          d: {
            ...color("#000000"),
            $extensions: { "com.antelopejs.dms": true },
          },
          e: {
            ...color("#000000"),
            $extensions: { "org.example": { public: "any" } },
          },
        },
      }),
    ]),
  );
  assert.deepEqual(
    issues.map(({ file, path, message }) => [
      file,
      path,
      message.split(":")[0],
    ]),
    [
      ["base.tokens.json", "a.$extensions", "com.antelopejs.dms public"],
      ["base.tokens.json", "b.$extensions", "com.antelopejs.dms"],
      ["base.tokens.json", "c.$extensions", "com.antelopejs.dms declaredBy"],
      ["base.tokens.json", "d.$extensions", "com.antelopejs.dms"],
    ],
  );
  assert.match(issues[1]?.message ?? "", /"pubic"/u);
});

await test("a token another package's stylesheet declares stays out of every CSS block, yet resolves, feeds an alias and gives a role its palette in the resolved values, and a design system that changes it writes its own value; a compiler that writes it twice, or drops it from the resolved values, fails it", () => {
  const mirror = tokensDesign({
    theme: { roles: { secondary: "violet" } },
    base: {
      $extensions: dms({ declaredBy: "tailwindcss" }),
      color: {
        $type: "color",
        violet: {
          ...palette(() => "#7c3aed"),
          500: {
            $value: { colorSpace: "oklch", components: [0.606, 0.25, 292.717] },
          },
          600: {
            $value: {
              colorSpace: "oklch",
              components: [0.541, 0.281, 293.009],
            },
          },
        },
      },
    },
    light: {
      dms: { "data-7": { $type: "color", $value: "{color.violet.500}" } },
    },
    dark: {},
  });
  const plain = compileDesign([mirror]);
  assert.deepEqual(
    declaredNames(plain.css).filter((name) => name.startsWith("--color-")),
    [],
  );
  assert.equal(
    blockOf(plain.css, ":root").get("--dms-data-7"),
    "oklch(0.606 0.25 292.717)",
  );
  assert.equal(plain.resolved.light["--color-violet-500"], "#8e51ff");
  assert.equal(plain.resolved.light["--ui-color-secondary-500"], "#8e51ff");
  const project = tokensDesign({
    dark: { color: { violet: { 600: color("#6d28d9") } } },
    light: {},
  });
  const changed = compileDesign([mirror, project]);
  assert.deepEqual(
    declaredNames(changed.css).filter((name) => name.startsWith("--color-")),
    ["--color-violet-600"],
  );
  assert.equal(
    blockOf(changed.css, ".dark").get("--color-violet-600"),
    "#6d28d9",
  );
});

await test("a variable is described by what every scheme shares, else by the light step, and by a dark or contrast note only when nothing else describes it, in a later design system too; a list that takes the last layer's text tells agents the dark step's story and fails it", () => {
  const ink = (/** @type {string} */ $description) => ({
    ...color("#204060", { public: true }),
    $description,
  });
  const dmsDefault = tokensDesign({
    base: { font: ink("Shared.") },
    light: { font: ink("Again in light."), bg: ink("Cards.") },
    dark: { bg: ink("Dark cards."), veil: ink("Dark only.") },
    increased: { bg: ink("Stronger cards.") },
  });
  const project = tokensDesign({
    light: { font: ink("Project, in light.") },
    dark: { bg: ink("Project, in dark.") },
  });
  const descriptions = (
    /** @type {import("../dist/index.js").DesignSource[]} */ ...sources
  ) =>
    Object.fromEntries(
      compileDesign(sources).publicVariables.map(({ name, description }) => [
        name,
        description,
      ]),
    );
  assert.deepEqual(descriptions(dmsDefault), {
    "--bg": "Cards.",
    "--font": "Shared.",
    "--veil": "Dark only.",
  });
  assert.deepEqual(descriptions(dmsDefault, project), {
    "--bg": "Cards.",
    "--font": "Project, in light.",
    "--veil": "Dark only.",
  });
});
