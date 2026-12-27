import assert from "node:assert/strict";
import test from "node:test";
import {
  applyImport,
  importTokensStudio,
  resolveDesign,
} from "../dist/index.js";
import { designOf, fixtureText, issuesOf } from "./helpers/designs.mjs";

const DTCG = fixtureText("imports/tokens-studio/default-dtcg.json");
const LEGACY = fixtureText("imports/tokens-studio/transformer-legacy.json");

/**
 * @param {Record<string, string>} files
 * @param {"light" | "dark"} theme
 * @param {string} path
 */
const cssAt = (files, theme, path) => {
  const design = designOf(files);
  assert.ok(design !== undefined);
  return resolveDesign([design], { theme, contrast: "normal" }).get(path)?.css;
};

/** @param {import("../dist/index.js").ImportProposal} proposal */
const row = (proposal, id) => proposal.rows.find((each) => each.id === id);

await test("both forms of a Tokens Studio export are read in full: every value is in a row or left out with its reason, 166 and 35; an importer that reads only the $value form fails it", () => {
  for (const [text, total] of [
    [DTCG, 166],
    [LEGACY, 35],
  ]) {
    const proposal = importTokensStudio(text);
    const values = proposal.rows.reduce(
      (count, each) => count + Object.keys(each.values).length,
      0,
    );
    assert.equal(values + proposal.leftovers.length, total);
    assert.ok(proposal.leftovers.every((leftover) => leftover.reason !== ""));
  }
});

await test("a set named light or dark applies in that theme, and a reference stays a reference to the placed palette; an import that copies #4a5568 into ui.text-muted fails it", () => {
  const proposal = importTokensStudio(DTCG);
  assert.deepEqual(row(proposal, "fg.muted")?.values, {
    light: { kind: "alias", row: "colors.gray.700" },
    dark: { kind: "alias", row: "colors.gray.300" },
  });
  const files = applyImport(proposal);
  assert.equal(
    JSON.parse(files["tokens/light.tokens.json"] ?? "{}").ui["text-muted"]
      .$value,
    "{color.gray.700}",
  );
  assert.equal(cssAt(files, "light", "ui.text-muted"), "#4a5568");
  assert.equal(cssAt(files, "dark", "ui.text-muted"), "#e2e8f0");
});

await test("a set that applies everywhere may reference a token each theme defines, and it follows the theme; an import that drops card.background or freezes it to light fails it", () => {
  const proposal = importTokensStudio(DTCG);
  assert.deepEqual(row(proposal, "card.background")?.values, {
    base: { kind: "alias", row: "bg.default" },
  });
  const files = applyImport(proposal);
  assert.equal(cssAt(files, "light", "ui.bg-elevated"), "#ffffff");
  assert.equal(cssAt(files, "dark", "ui.bg-elevated"), "#1a202c");
});

await test('math over references is evaluated with a note, in both forms; an import that keeps "{dimension.xs} * {dimension.scale}" as text or misses the legacy $sizing.base fails it', () => {
  const sm = row(importTokensStudio(DTCG), "dimension.sm");
  assert.equal(
    sm?.values.base?.kind === "literal" ? sm.values.base.css : "",
    "8px",
  );
  assert.ok(sm?.notes.includes("math evaluated: the expression is not kept"));
  const large = row(importTokensStudio(LEGACY), "sizing.large");
  assert.equal(
    large?.values.base?.kind === "literal" ? large.values.base.css : "",
    "8px",
  );
});

await test("a set that applies everywhere evaluates a value over a token each theme defines once per theme; an import that evaluates it once, from light, fails it", () => {
  const proposal = importTokensStudio(
    JSON.stringify({
      global: {
        space: { value: "{unit} * 2", type: "spacing" },
        elevation: {
          value: { x: "0", y: "1", blur: "2", spread: "0", color: "{tint}" },
          type: "boxShadow",
        },
      },
      light: {
        unit: { value: "2", type: "spacing" },
        tint: { value: "#000000", type: "color" },
        gap: { value: "{space}", type: "spacing" },
      },
      dark: {
        unit: { value: "3", type: "spacing" },
        tint: { value: "#ffffff", type: "color" },
        gap: { value: "{space}", type: "spacing" },
      },
    }),
  );
  /**
   * @param {string} id
   * @param {import("../dist/index.js").ImportContext} context
   */
  const css = (id, context) => {
    const value = row(proposal, id)?.values[context];
    return value?.kind === "literal" ? value.css : value?.kind;
  };
  assert.deepEqual(
    [css("space", "light"), css("space", "dark")],
    ["4px", "6px"],
  );
  assert.equal(css("space", "base"), undefined);
  assert.deepEqual(
    [css("elevation", "light"), css("elevation", "dark")],
    ["0px 1px 2px 0px #000000", "0px 1px 2px 0px #ffffff"],
  );
  assert.equal(css("gap", "dark"), "alias");
});

await test("a loop in one theme only leaves the other theme's value whatever the token order; an import that caches the loop as unthemed fails it in one order", () => {
  /** @param {boolean} loopFirst */
  const darkOf = (loopFirst) => {
    const b = { value: "{L} * 2", type: "spacing" };
    const c = { value: "{b} + 1", type: "spacing" };
    const z = { value: "{b} + 0", type: "spacing" };
    const global = loopFirst ? { z, b, c } : { c, z, b };
    const proposal = importTokensStudio(
      JSON.stringify({
        global,
        light: { L: { value: "{c}", type: "spacing" } },
        dark: { L: { value: "5", type: "spacing" } },
      }),
    );
    const value = row(proposal, "c")?.values.dark;
    return value?.kind === "literal" ? value.css : value?.kind;
  };
  assert.deepEqual([darkOf(true), darkOf(false)], ["11px", "11px"]);
});

await test('what DTCG cannot hold is left out with its reason: composites, color functions over references, multi-values, percentages and Tokens Studio functions; an import that writes "8 64" as a length fails it', () => {
  const kinds = new Map(
    importTokensStudio(DTCG).leftovers.map((leftover) => [
      leftover.source,
      leftover.kind,
    ]),
  );
  assert.equal(kinds.get("theme: typography.H1.Bold"), "type");
  assert.equal(kinds.get("dark: shadows.default"), "formula");
  assert.equal(kinds.get("core: spacing.multi-value"), "invalid");
  assert.equal(kinds.get("core: letterSpacing.increased"), "unit");
  assert.equal(kinds.get("core: fontSizes.h1"), "formula");
});

await test("an imported font gets a generic family after it, with a note, since its files do not come with it, or the text falls back to serif; an import that writes Roboto alone fails it", () => {
  const files = applyImport(importTokensStudio(DTCG));
  assert.equal(cssAt(files, "light", "font.sans"), '"Roboto", sans-serif');
});

await test("Tokens Studio palettes land on tier 1 with the steps they have, nine from 100 to 900; an import that invents 50 and 950 fails it", () => {
  const steps = importTokensStudio(DTCG)
    .rows.filter(
      (each) =>
        each.target?.kind === "palette" && each.target.palette === "gray",
    )
    .map((each) => (each.target?.kind === "palette" ? each.target.step : ""));
  assert.deepEqual(steps, [
    "100",
    "200",
    "300",
    "400",
    "500",
    "600",
    "700",
    "800",
    "900",
  ]);
});

await test("text that is not JSON is refused with a DesignError; an import that returns an empty proposal fails it", () => {
  assert.ok(issuesOf(() => importTokensStudio("{")).length > 0);
});

await test("a font weight outside 1 to 1000, which no token holds, is left out with its reason; an importer that offers 1200 as a row lets the person map it, and the whole import is then refused, fails it", () => {
  const proposal = importTokensStudio(
    JSON.stringify({
      global: {
        weight: Object.fromEntries(
          ["0", "1", "1000", "1200"].map((value) => [
            `w${value}`,
            { $type: "fontWeights", $value: value },
          ]),
        ),
      },
    }),
  );
  assert.deepEqual(
    proposal.rows.map(({ id }) => id),
    ["weight.w1", "weight.w1000"],
  );
  assert.deepEqual(
    proposal.leftovers.map(({ source, kind }) => [source, kind]),
    [
      ["global: weight.w0", "invalid"],
      ["global: weight.w1200", "invalid"],
    ],
  );
});

await test("an imported palette named like a role gives the role, whatever color a name suggests for it; an import that lets the guess win overwrites primary.600 with a step generated from chart.accent and fails it", () => {
  const color = (/** @type {string} */ value) => ({
    $type: "color",
    $value: value,
  });
  const steps = {
    50: "#eff6ff",
    100: "#dbeafe",
    200: "#bfdbfe",
    300: "#93c5fd",
    400: "#60a5fa",
    500: "#3b82f6",
    600: "#2563eb",
    700: "#1d4ed8",
    800: "#1e40af",
    900: "#1e3a8a",
    950: "#172554",
  };
  const proposal = importTokensStudio(
    JSON.stringify({
      global: {
        primary: Object.fromEntries(
          Object.entries(steps).map(([step, value]) => [step, color(value)]),
        ),
        chart: { accent: color("#f97316") },
      },
    }),
  );
  assert.deepEqual(proposal.roles.primary, {
    kind: "palette",
    palette: "primary",
    confidence: 0.9,
  });
  const files = applyImport(proposal);
  for (const [step, value] of Object.entries(steps))
    assert.equal(cssAt(files, "light", `color.primary.${step}`), value, step);
});

await test("math on lengths of one unit gives a length in that unit, and math with no length as its result is left out; an import that evaluates unitless numbers alone calls 4px * 2 a multi-value and fails it", () => {
  const sizes = {
    base: "4px",
    rem: "1rem",
    sum: "{base} + 2px",
    double: "{base} * 2",
    nested: "{sum} * 2",
    half: "{rem}/2",
    minus: "{base} - 1px",
    written: "1.5rem * 2",
    mixed: "{base} + {rem}",
    unitless: "{base} + 2",
    square: "{base} * {base}",
    ratio: "{base} / 2px",
    pair: "4px -8px",
  };
  const proposal = importTokensStudio(
    JSON.stringify({
      core: Object.fromEntries(
        Object.entries(sizes).map(([name, value]) => [
          name,
          { $type: "dimension", $value: value },
        ]),
      ),
    }),
  );
  const values = Object.fromEntries(
    proposal.rows.map(({ id, values: { base } }) => [
      id,
      base?.kind === "literal" ? base.css : undefined,
    ]),
  );
  assert.deepEqual(values, {
    base: "4px",
    rem: "1rem",
    sum: "6px",
    double: "8px",
    nested: "12px",
    half: "0.5rem",
    minus: "3px",
    written: "3rem",
  });
  assert.deepEqual(
    proposal.leftovers.map(({ source }) => source),
    ["mixed", "unitless", "square", "ratio", "pair"].map(
      (name) => `core: ${name}`,
    ),
  );
});

await test("a color with a Tokens Studio modifier is left out with its reason, and so is what reads it; an import that takes #2563eb for a color lightened by 90 % fails it", () => {
  const modify = { type: "lighten", value: "0.9", space: "lch" };
  const proposal = importTokensStudio(
    JSON.stringify({
      core: {
        base: { $type: "color", $value: "#2563eb" },
        bg: {
          default: {
            $type: "color",
            $value: "{base}",
            $extensions: { "studio.tokens": { modify } },
          },
        },
        panel: { $type: "color", $value: "{bg.default}" },
      },
    }),
  );
  assert.deepEqual(
    proposal.rows.map(({ id }) => id),
    ["base"],
  );
  assert.deepEqual(
    proposal.leftovers.map(({ source, kind }) => [source, kind]),
    [
      ["core: bg.default", "formula"],
      ["core: panel", "reference"],
    ],
  );
});

await test("a set applies in a theme when a word of its name is light or dark, however the name writes it; an import that finds light in highlight leaves dark without its values and fails it", () => {
  const contextsOf = (/** @type {string} */ set) => {
    const [found] = importTokensStudio(
      JSON.stringify({ [set]: { a: { $type: "color", $value: "#123456" } } }),
    ).rows;
    return Object.keys(found?.values ?? {});
  };
  for (const set of ["components/highlight", "spotlight", "global"])
    assert.deepEqual(contextsOf(set), ["base"], set);
  for (const set of [
    "light",
    "theme/Light",
    "lightMode",
    "colorsLight",
    "LIGHT_2",
    "lighttheme",
  ])
    assert.deepEqual(contextsOf(set), ["light"], set);
  for (const set of [
    "dark",
    "Dark mode",
    "themeDark",
    "darkmode",
    "semantic-dark",
  ])
    assert.deepEqual(contextsOf(set), ["dark"], set);
});

await test("a percentage whose number does not read is left out, and one that reads is a fraction; an import that turns 1.2.3% into NaN fails it", () => {
  const { rows, leftovers } = importTokensStudio(
    JSON.stringify({
      core: {
        broken: { $type: "opacity", $value: "1.2.3%" },
        half: { $type: "opacity", $value: "50%" },
      },
    }),
  );
  assert.deepEqual(
    rows.map(({ id, values: { base } }) => [
      id,
      base?.kind === "literal" ? base.css : undefined,
    ]),
    [["half", "0.5"]],
  );
  assert.deepEqual(
    leftovers.map(({ source, kind }) => [source, kind]),
    [["core: broken", "invalid"]],
  );
});
