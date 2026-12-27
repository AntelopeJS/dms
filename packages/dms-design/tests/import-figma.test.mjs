import assert from "node:assert/strict";
import test from "node:test";
import {
  applyImport,
  dmsDefaultDesign,
  importFigma,
  resolveDesign,
} from "../dist/index.js";
import { designOf, fixtureFiles, issuesOf } from "./helpers/designs.mjs";

const HARBOR = fixtureFiles("imports/figma-native/harbor");
const LANTERN = fixtureFiles("imports/figma-native/lantern");
const REST = fixtureFiles("imports/figma-api-2024");

/**
 * @param {Record<string, string>} files
 * @param {"light" | "dark"} theme
 * @param {"normal" | "increased"} contrast
 * @param {string} path
 */
const cssAt = (files, theme, contrast, path) => {
  const design = designOf(files);
  assert.ok(design !== undefined);
  return resolveDesign([design], { theme, contrast }).get(path)?.css;
};

/** @param {import("../dist/index.js").ImportProposal} proposal */
const counted = (proposal) =>
  proposal.rows.reduce(
    (count, row) => count + Object.keys(row.values).length,
    0,
  ) + proposal.leftovers.length;

/**
 * @param {Record<string, Record<string, string>>} modes
 */
const nativeExport = (modes) =>
  Object.entries(modes).map(([mode, colors]) => {
    /** @type {Record<string, Record<string, unknown>>} */
    const json = { $extensions: { "com.figma.modeName": mode } };
    for (const [path, hex] of Object.entries(colors)) {
      const [group = "", name = ""] = path.split("/");
      json[group] = {
        ...json[group],
        [name]: { $type: "color", $value: hex },
      };
    }
    return { name: `${mode}.tokens.json`, text: JSON.stringify(json) };
  });

await test("a native export's Light, Dark and high-contrast modes become the DMS contexts, the others are left out as another theme or a missing contrast; an import that reads Coral LT as light or drops the medium-contrast values silently fails it", () => {
  const proposal = importFigma(HARBOR);
  assert.equal(counted(proposal), 14 * 8);
  const byMode = new Map();
  for (const leftover of proposal.leftovers)
    byMode.set(leftover.mode, leftover.kind);
  assert.equal(byMode.get("Coral LT"), "alternative-theme");
  assert.equal(byMode.get("Coral DT"), "alternative-theme");
  assert.equal(byMode.get("Light Medium Contrast"), "no-context");
  assert.equal(byMode.get("Dark Medium Contrast"), "no-context");
  const canvas = proposal.rows.find((row) => row.id === "Surfaces/Canvas");
  assert.deepEqual(Object.keys(canvas?.values ?? {}).sort(), [
    "dark",
    "dark-increased",
    "light",
    "light-increased",
  ]);
});

await test("each mode's value reaches its input once applied, high contrast included, through the resolver's two independent axes; an apply that gives dark the light high-contrast value fails it", () => {
  const files = applyImport(importFigma(HARBOR));
  assert.equal(cssAt(files, "light", "normal", "ui.text"), "#1b2830");
  assert.equal(cssAt(files, "dark", "normal", "ui.text"), "#e3ecf1");
  assert.equal(cssAt(files, "light", "increased", "ui.text"), "#000000");
  assert.equal(cssAt(files, "dark", "increased", "ui.text"), "#ffffff");
});

await test("names outside a known table get a scored guess, a family and a level near 0.7, a family alone lower, and no two rows take one variable; an import that maps Ink/Soft to ui.text or gives a guess full confidence fails it", () => {
  const proposal = importFigma(HARBOR);
  const target = (id) => proposal.rows.find((row) => row.id === id);
  assert.deepEqual(target("Ink/Soft")?.target, {
    kind: "token",
    path: "ui.text-muted",
  });
  assert.equal(target("Ink/Soft")?.confidence, 0.7);
  assert.equal(target("Surfaces/Canvas")?.confidence, 0.5);
  assert.deepEqual(target("Lines/Strong")?.target, {
    kind: "token",
    path: "ui.border-accented",
  });
  const paths = proposal.rows.flatMap((row) =>
    row.target?.kind === "token" ? [row.target.path] : [],
  );
  assert.equal(new Set(paths).size, paths.length);
  assert.deepEqual(proposal.roles.primary, {
    kind: "color",
    row: "Roles/Brand",
    confidence: 0.6,
  });
  assert.equal(proposal.roles.error?.kind, "color");
  assert.equal(target("Roles/On Brand")?.target, undefined);
});

await test("a string variable and an IC mode name read as Figma writes them: the string is left out with its reason and IC - Light is the light high contrast; an import that types the string or loses the IC modes fails it", () => {
  const proposal = importFigma(LANTERN);
  const mode = proposal.leftovers.filter(
    (leftover) => leftover.source === "Mode",
  );
  assert.equal(mode.length, 4);
  assert.ok(mode.every((leftover) => leftover.kind === "type"));
  const muted = proposal.rows.find((row) => row.id === "Text/Muted");
  assert.deepEqual(Object.keys(muted?.values ?? {}).sort(), [
    "dark",
    "dark-increased",
    "light",
    "light-increased",
  ]);
  const files = applyImport(proposal);
  assert.equal(
    cssAt(files, "light", "increased", "ui.text-muted"),
    "rgb(58 62 72 / 0.8)",
  );
});

await test("an alias follows its target across groups and modes, and an alias to a value outside the export is left out; an import that copies the light value into dark fails it", () => {
  const proposal = importFigma(LANTERN);
  const inactive = proposal.rows.find((row) => row.id === "Controls/Inactive");
  assert.deepEqual(inactive?.values.dark, { kind: "alias", row: "Text/Muted" });
  const broken = importFigma([
    {
      name: "Light.tokens.json",
      text: JSON.stringify({
        $extensions: { "com.figma.modeName": "Light" },
        Text: { Link: { $type: "color", $value: "{Brand.Missing}" } },
      }),
    },
  ]);
  assert.deepEqual(
    broken.leftovers.map((leftover) => leftover.kind),
    ["reference"],
  );
});

await test('a plugin\'s single-file export applies under every input, its color strings and numbers read with a note, and values of the wrong type are left out; an import that forces it into light or keeps "Inter" as a length fails it', () => {
  const harbor = importFigma(
    fixtureFiles("imports/figma-plugin").filter(
      (file) => file.name === "harbor.json",
    ),
  );
  assert.ok(
    harbor.rows.every((row) => Object.keys(row.values).join() === "base"),
  );
  const hover = harbor.rows.find((row) => row.id === "States/Brand/Hover");
  assert.ok(hover?.notes.includes("a color string read as a DTCG color"));
  assert.equal(
    hover?.values.base?.kind === "literal" ? hover.values.base.css : "",
    "rgb(47 111 143 / 0.0784313725490196)",
  );
  const small = harbor.rows.find((row) => row.id === "Corner/Small");
  assert.deepEqual(small?.target, { kind: "token", path: "radius.sm" });
  assert.deepEqual(
    harbor.leftovers.map((leftover) => [leftover.source, leftover.kind]),
    [
      ["Typeface/Body", "invalid"],
      ["Typeface/Weight", "invalid"],
    ],
  );
  const elevation = harbor.rows.find((row) => row.id === "Elevation/1");
  assert.equal(
    elevation?.values.base?.kind === "literal" ? elevation.values.base.css : "",
    "0px 1px 3px 1px rgb(0 0 0 / 0.14901960784313725), 0px 1px 2px 0px rgb(0 0 0 / 0.30196078431372547)",
  );
});

await test("REST API files name their collection and mode: a collection without light or dark takes its first mode, the others are another theme, and aliases reach across collections; an import that takes Modern's gray 50 (#f1f1f1) fails it", () => {
  const proposal = importFigma(REST);
  assert.equal(counted(proposal), 104);
  const alternative = proposal.leftovers.filter(
    (leftover) => leftover.kind === "alternative-theme",
  );
  assert.equal(alternative.length, 31);
  assert.ok(alternative.every((leftover) => leftover.mode === "Modern Theme"));
  const text = proposal.rows.find((row) => row.id === "text/text-primary");
  assert.deepEqual(text?.values.light, {
    kind: "alias",
    row: "color/gray/900",
  });
  const palette = proposal.rows.filter((row) => row.target?.kind === "palette");
  assert.equal(palette.length, 6);
  const files = applyImport(proposal);
  assert.equal(cssAt(files, "dark", "normal", "ui.border"), "#eedeff");
});

await test("Material 3 names map through its table: primary, secondary and error become roles, surfaces and text the DMS variables, at full confidence; an import that scores them as guesses fails it", () => {
  const proposal = importFigma(
    nativeExport({
      Light: {
        "Schemes/Primary": "#3a5ba0",
        "Schemes/Secondary": "#5c6378",
        "Schemes/Error": "#ba1a1a",
        "Schemes/Surface": "#faf9fd",
        "Schemes/On Surface": "#1a1b20",
        "Schemes/On Surface Variant": "#44474f",
        "Schemes/Outline Variant": "#c4c6d0",
        "Schemes/Surface Container": "#efedf1",
      },
    }),
  );
  assert.equal(proposal.vocabulary, "material");
  assert.deepEqual(
    Object.fromEntries(
      Object.entries(proposal.roles).map(([role, source]) => [
        role,
        source?.kind === "color" ? source.row : "",
      ]),
    ),
    {
      primary: "Schemes/Primary",
      secondary: "Schemes/Secondary",
      error: "Schemes/Error",
    },
  );
  const surface = proposal.rows.find((row) => row.id === "Schemes/Surface");
  assert.deepEqual(surface?.target, { kind: "token", path: "ui.bg" });
  assert.equal(surface?.confidence, 1);
});

await test("iOS names map through its table: the accents are the status roles and the labels the text levels; an import that takes Accents/Blue as primary fails it", () => {
  const proposal = importFigma(
    nativeExport({
      Light: {
        "Accents/Red": "#e0352f",
        "Accents/Blue": "#1e6ff0",
        "Labels/Primary": "#101114",
        "Labels/Secondary": "#3c3c4399",
        "Backgrounds/Primary": "#ffffff",
        "Separators/Opaque": "#c6c6c8",
      },
    }),
  );
  assert.equal(proposal.vocabulary, "ios");
  assert.equal(proposal.roles.primary, undefined);
  assert.deepEqual(proposal.roles.info, {
    kind: "color",
    row: "Accents/Blue",
    confidence: 1,
  });
  assert.deepEqual(
    proposal.rows.find((row) => row.id === "Labels/Secondary")?.target,
    { kind: "token", path: "ui.text-muted" },
  );
});

await test("a file that is not JSON is refused with a DesignError naming it; an import that skips the file fails it", () => {
  const issues = issuesOf(() =>
    importFigma([{ name: "Light.tokens.json", text: "{" }]),
  );
  assert.equal(issues[0]?.file, "Light.tokens.json");
});

await test("a blank name in a list of font families is left out of the stack, and a list of blanks is no family; an importer that keeps the blank has the whole import refused and fails it", () => {
  /** @param {string[]} families */
  const importFamilies = (families) =>
    importFigma([
      {
        name: "Light.tokens.json",
        text: JSON.stringify({
          $extensions: { "com.figma.modeName": "Light" },
          font: { body: { $type: "fontFamily", $value: families } },
        }),
      },
    ]);
  assert.equal(
    cssAt(
      applyImport(importFamilies(["Inter", " "])),
      "light",
      "normal",
      "font.sans",
    ),
    '"Inter", sans-serif',
  );
  const blank = importFamilies([""]);
  assert.deepEqual(blank.rows, []);
  assert.equal(blank.leftovers[0]?.kind, "invalid");
});

await test("a high-contrast mode of one theme leaves the other theme the DMS default's own value at increased contrast; an apply that writes it for both gives white text on white in light and fails it", () => {
  const dms = dmsDefaultDesign();
  /** @type {{ mode: string, given: "light" | "dark", other: "light" | "dark", normal: string, high: string }[]} */
  const cases = [
    {
      mode: "Dark",
      given: "dark",
      other: "light",
      normal: "#e0e0e0",
      high: "#ffffff",
    },
    {
      mode: "Light",
      given: "light",
      other: "dark",
      normal: "#222222",
      high: "#000000",
    },
  ];
  for (const { mode, given, other, normal, high } of cases) {
    const design = designOf(
      applyImport(
        importFigma(
          nativeExport({
            [mode]: { "text/primary": normal },
            [`${mode} High Contrast`]: { "text/primary": high },
          }),
        ),
      ),
    );
    assert.ok(design !== undefined);
    /**
     * @param {readonly import("../dist/index.js").DesignSource[]} sources
     * @param {"light" | "dark"} theme
     */
    const text = (sources, theme) =>
      resolveDesign(sources, { theme, contrast: "increased" }).get("ui.text")
        ?.css;
    const sources = [...dms.sources, design];
    assert.equal(text(sources, given), high, given);
    assert.equal(text(sources, other), text(dms.sources, other), other);
  }
});

await test("a variable that two collections name alike keeps one value and lists the other, whichever file comes first; an import that shares the row between them loses a value without a word, or both when one aliases the other, and fails it", () => {
  const file = (
    /** @type {string} */ collection,
    /** @type {string} */ value,
  ) => ({
    name: `${collection}.Mode 1.json`,
    text: JSON.stringify({ background: { $type: "color", $value: value } }),
  });
  const primitives = file("Primitives", "#fafafa");
  const alias = file("Tokens", "{background}");
  for (const files of [
    [primitives, file("Tokens", "#111111")],
    [primitives, alias],
    [alias, primitives],
  ]) {
    const { rows, leftovers } = importFigma(files);
    assert.deepEqual(
      rows.map(({ values: { base } }) =>
        base?.kind === "literal" ? base.css : undefined,
      ),
      ["#fafafa"],
    );
    assert.equal(leftovers.length, 1);
    assert.ok(leftovers[0]?.reason.includes("same name"));
  }
});
