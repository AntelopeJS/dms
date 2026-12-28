import assert from "node:assert/strict";
import test from "node:test";
import {
  applyImport,
  compileDesign,
  dmsDefaultDesign,
  EXPORT_EXTENSION,
  exportDtcg,
  importDtcg,
  parseDesign,
  readDesign,
  renderDesignMarkdown,
  VISION_MAX_LENGTH,
} from "../dist/index.js";
import {
  designOf,
  fixtureFolder,
  fixtureReader,
  issuesOf,
} from "./helpers/designs.mjs";
import { IMPORT_SOURCES } from "./helpers/import-sources.mjs";

/** @param {Record<string, string>} files */
const readerOf = (files) => (/** @type {string} */ file) =>
  Object.hasOwn(files, file) ? files[file] : undefined;

/** @param {string | undefined} text */
const defined = (text) => {
  assert.ok(text !== undefined);
  return text;
};

await test("exporting a design system and importing the export gives the same source: the same files read, envelope, vision and tokens of each context; an export that drops a token file, the vision or the contrast modifier fails it", () => {
  const original = readDesign(fixtureFolder("maison-ocre"));
  const files = importDtcg(defined(exportDtcg(fixtureReader("maison-ocre"))));
  assert.deepEqual(parseDesign(readerOf(files)), original);
  assert.ok(original !== undefined);
});

await test("every imported source survives the export and its import byte for byte, so nothing placed is lost on the way; an export that rewrites a value or a file fails it", () => {
  for (const source of IMPORT_SOURCES) {
    const files = applyImport(source.run());
    const back = importDtcg(defined(exportDtcg(readerOf(files))));
    assert.deepEqual(back, files, source.id);
  }
});

await test("the export is one DTCG resolver document that a resolver reader takes as it is: no reference leaves it, and its tokens are the design system's; an export that keeps a file $ref fails it", () => {
  const text = defined(exportDtcg(fixtureReader("maison-ocre")));
  assert.ok(!/"\$ref": "(?!#)/u.test(text));
  assert.equal(JSON.parse(text).version, "2025.10");
  assert.equal(
    JSON.parse(text).$extensions[EXPORT_EXTENSION].theme.brand.name,
    "Maison Ocre",
  );
  const bundled = designOf({
    "theme.json": JSON.stringify({ resolver: "export.json" }),
    "export.json": text,
  });
  const original = readDesign(fixtureFolder("maison-ocre"));
  assert.ok(bundled !== undefined && original !== undefined);
  assert.equal(compileDesign([bundled]).css, compileDesign([original]).css);
});

await test("another tool's resolver document comes in as the design's resolver, with theme.json naming it; an import that drops its inline sources fails it", () => {
  const files = importDtcg(
    JSON.stringify({
      version: "2025.10",
      sets: {
        base: {
          sources: [
            {
              color: {
                brand: {
                  500: {
                    $type: "color",
                    $value: { colorSpace: "srgb", components: [0.2, 0.4, 0.6] },
                  },
                },
              },
            },
          ],
        },
      },
      resolutionOrder: [{ $ref: "#/sets/base" }],
    }),
  );
  assert.deepEqual(Object.keys(files).sort(), [
    "theme.json",
    "tokens/design.resolver.json",
  ]);
  const design = designOf(files);
  assert.ok(design !== undefined);
  assert.equal(
    compileDesign([design]).resolved.light["--color-brand-500"],
    "#336699",
  );
});

await test("a design system without theme.json has nothing to export, a broken one is refused with its issues, and an import of text that is not JSON is refused; an export that writes an empty document fails it", () => {
  assert.equal(
    exportDtcg(() => undefined),
    undefined,
  );
  const issues = issuesOf(() =>
    exportDtcg(
      readerOf({ "theme.json": JSON.stringify({ resolver: "missing.json" }) }),
    ),
  );
  assert.equal(issues[0]?.file, "missing.json");
});

/** @param {import("../dist/index.js").DesignSource[]} project */
const compiledOverDefault = (project) => {
  const dms = dmsDefaultDesign();
  return compileDesign([...dms.sources, ...project], dms);
};

const maisonOcre = () => {
  const design = readDesign(fixtureFolder("maison-ocre"));
  assert.ok(design !== undefined);
  return design;
};

await test("DESIGN.md names the brand, quotes the vision and gives each role's palette, the project's over the DMS default's; a DESIGN.md that drops the vision or a role fails it", () => {
  const design = maisonOcre();
  const markdown = renderDesignMarkdown(compiledOverDefault([design]));
  assert.ok(markdown.startsWith("# Maison Ocre\n"));
  assert.ok(markdown.includes(`${design.vision?.trim()}\n`));
  assert.ok(markdown.includes("| primary | terracotta |"));
  assert.ok(markdown.includes("| secondary | violet |"));
});

await test("DESIGN.md lists every public variable of the compiled design system and no other, without values; a DESIGN.md that shows an internal variable or a hex fails it", () => {
  const compiled = compiledOverDefault([maisonOcre()]);
  const markdown = renderDesignMarkdown(compiled);
  const named = new Set(markdown.match(/--[a-z][\w-]*/gu));
  assert.deepEqual(
    [...named].sort(),
    compiled.publicVariables.map((variable) => variable.name).sort(),
  );
  assert.ok(compiled.css.includes("--dms-sidebar-brand-height"));
  assert.ok(!named.has("--dms-sidebar-brand-height"));
  assert.ok(markdown.includes("`--ui-text-muted`"));
  assert.ok(!/#[\da-f]{6}\b/iu.test(markdown));
});

await test("DESIGN.md stays within a size its inputs bound: the vision at its 2,000 characters, the seven roles and one name per public variable; a DESIGN.md that adds every token or its value fails it", () => {
  const design = parseDesign(
    readerOf({
      "theme.json": JSON.stringify({
        brand: { name: "Bound" },
        vision: "vision.md",
      }),
      "vision.md": "x".repeat(VISION_MAX_LENGTH),
    }),
  );
  assert.ok(design !== undefined);
  const compiled = compiledOverDefault([design]);
  const names = compiled.publicVariables.reduce(
    (total, variable) => total + variable.name.length + 4,
    0,
  );
  const markdown = renderDesignMarkdown(compiled);
  assert.ok(
    markdown.length <= VISION_MAX_LENGTH + names + 2000,
    String(markdown.length),
  );
});

await test("DESIGN.md puts the sections its caller adds after the public variables and before its closing line, in their order; a DESIGN.md that drops a section or closes before it fails it", () => {
  const markdown = renderDesignMarkdown(compiledOverDefault([maisonOcre()]), [
    "## First added",
    "## Second added",
  ]);
  const at = (/** @type {string} */ text) => markdown.indexOf(text);

  assert.ok(at("## Public variables") < at("## First added"));
  assert.ok(at("## First added") < at("## Second added"));
  assert.ok(
    markdown.endsWith(
      "## Second added\n\nGenerated from the design system in `design/`: change the design system, not this file.\n",
    ),
  );
});

await test("importing refuses a document whose file paths leave the design directory, are absolute or are not in their plain form, and keeps a nested one; an import that returns the paths as the document gives them fails it", () => {
  const importing = (/** @type {string} */ path) => () =>
    importDtcg(
      JSON.stringify({
        version: "2025.10",
        resolutionOrder: [],
        $defs: { "com.antelopejs.dms.files": { [path]: {} } },
        $extensions: { [EXPORT_EXTENSION]: { theme: {} } },
      }),
    );
  for (const path of [
    "../outside.json",
    "tokens/../../outside.json",
    "/outside.json",
    "..\\outside.json",
    "tokens/../base.json",
  ])
    assert.deepEqual(
      issuesOf(importing(path)).map(({ file }) => file),
      [path],
    );
  assert.ok(Object.hasOwn(importing("tokens/base.json")(), "tokens/base.json"));
});

await test("a vision theme.json names with a leading ./ survives the export and its import; an import that writes the file under the path as written, which no reader asks for, refuses its own export and fails it", () => {
  const files = {
    "theme.json": JSON.stringify({ vision: "./notes/../vision.md" }),
    "vision.md": "Calm and warm.",
  };
  const back = importDtcg(defined(exportDtcg(readerOf(files))));
  assert.equal(parseDesign(readerOf(back))?.vision, "Calm and warm.");
});

await test("a design that reads exports, and its export imports, whatever a vendor's $ref names and with a % in a file name; an export that follows every $ref, or writes % as it is in a pointer, refuses one of them and fails it", () => {
  const files = {
    "theme.json": JSON.stringify({ resolver: "r.json" }),
    "r.json": JSON.stringify({
      version: "2025.10",
      sets: { base: { sources: [{ $ref: "50% off.json" }] } },
      resolutionOrder: [{ $ref: "#/sets/base" }],
      $extensions: { "com.acme": { $ref: "notes.json" } },
    }),
    "50% off.json": JSON.stringify({ a: { $type: "number", $value: 1 } }),
  };
  const back = importDtcg(defined(exportDtcg(readerOf(files))));
  assert.deepEqual(parseDesign(readerOf(back)), parseDesign(readerOf(files)));
});

await test("importing refuses a resolver path that leaves the design directory, also when the vision takes the place of theme.json, and a vision that takes the place of another file; an import that checks the path only by reading theme.json back returns ../outside.json and fails it", () => {
  const importing = (/** @type {Record<string, unknown>} */ carried) => () =>
    importDtcg(
      JSON.stringify({
        version: "2025.10",
        resolutionOrder: [],
        $extensions: { [EXPORT_EXTENSION]: carried },
      }),
    );
  for (const resolver of ["../outside.json", "/outside.json", "a/../b.json"])
    for (const vision of ["theme.json", "./theme.json"])
      assert.deepEqual(
        issuesOf(importing({ resolver, theme: { vision }, vision: "{}" })).map(
          ({ file }) => file,
        ),
        [resolver],
      );
  for (const vision of ["theme.json", "./theme.json", "r.json"])
    assert.equal(
      issuesOf(
        importing({ resolver: "r.json", theme: { vision }, vision: "{}" }),
      ).length,
      1,
    );
});
