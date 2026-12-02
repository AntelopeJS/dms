import fs from "node:fs";
import path from "node:path";
import type { ThemeLayerMigration } from "@antelopejs/interface-dms-builder";
import { expect } from "chai";
import { UpdateDesign } from "../../../implementations/dms-builder";
import { expectOk } from "./harness";
import {
  createDesignFixture,
  designFileNames,
  destroyDesignFixture,
  layerPath,
  OP_TIMEOUT,
  readDesignFile,
  readLayerFile,
  registerProjectLayer,
  writeDesignFile,
  writeLayerFile,
} from "./helpers/design-harness";
import { compiledDesign, writeLayer } from "./helpers/theme-migration-oracle";

const STYLESHEET = "app/assets/css/theme.css";

const ENTRY = `import "./app/assets/css/theme.css";
import type { DmsFrontendModule } from "#dms/frontend-module";

const projectFrontend: DmsFrontendModule = { setup() {} };

export default projectFrontend;
`;

const ASSISTANT_LIGHT = `--dms-assistant-halo: 0 0 0 6px color-mix(in srgb, var(--ui-color-ROLE-600) 10%, transparent);
  --dms-assistant-tint: color-mix(in srgb, var(--ui-color-ROLE-600) 8%, transparent);
  --dms-assistant-line: color-mix(in srgb, var(--ui-color-ROLE-600) 30%, transparent);`;

const ASSISTANT_DARK = `--dms-assistant-halo: 0 0 0 8px color-mix(in srgb, var(--ui-color-ROLE-400) 9%, transparent);
  --dms-assistant-tint: color-mix(in srgb, var(--ui-color-ROLE-400) 12%, transparent);
  --dms-assistant-line: color-mix(in srgb, var(--ui-color-ROLE-400) 40%, transparent);`;

const INTER_FILES = [
  "inter-5.3.0-latin-ext-wght-italic.woff2",
  "inter-5.3.0-latin-ext-wght-normal.woff2",
  "inter-5.3.0-latin-wght-italic.woff2",
  "inter-5.3.0-latin-wght-normal.woff2",
  "inter-5.3.0-OFL.txt",
];

function interFace(file: string): string {
  return `@font-face {
  font-family: "Inter";
  font-style: normal;
  font-weight: 100 900;
  font-display: swap;
  src: url("/branding/fonts/${file}") format("woff2");
}
`;
}

async function migrate(
  stylesheet: string,
  more: Record<string, string> = {},
): Promise<ThemeLayerMigration> {
  writeLayer({ "dms.frontend.ts": ENTRY, [STYLESHEET]: stylesheet, ...more });
  await registerProjectLayer();
  const updated = expectOk(
    await UpdateDesign({ action: "Migrate", migrateThemeLayer: true }),
    "UpdateDesign",
  );
  if (updated.themeLayer === undefined) throw new Error("no migration report");
  return updated.themeLayer;
}

function reasonOf(report: ThemeLayerMigration, what: string): string {
  const kept = report.kept.find((entry) => entry.what === what);
  if (kept === undefined) throw new Error(`${what} is not kept`);
  return kept.reason;
}

function destinationOf(report: ThemeLayerMigration, what: string): string {
  const moved = report.moved.find((entry) => entry.what === what);
  if (moved === undefined) throw new Error(`${what} did not move`);
  return moved.to;
}

describe("migrating a theme layer: what stays", function () {
  this.timeout(OP_TIMEOUT);

  beforeEach(() => createDesignFixture());
  afterEach(() => destroyDesignFixture());

  it("keeps a variable also declared outside a root rule, which would win where it lost before", async () => {
    const report = await migrate(
      ":root {\n  --color-brand-500: #10b981;\n}\n\n@layer utilities {\n  :root {\n    --color-brand-500: #059669;\n  }\n}\n",
    );
    expect(report.moved).to.deep.equal([]);
    expect(reasonOf(report, ":root { --color-brand-500 }")).to.include(
      "also declared under @layer utilities",
    );
    expect(readLayerFile(STYLESHEET)).to.include("--color-brand-500: #10b981");
  });

  it("keeps an !important declaration and a formula of the project's own", async () => {
    const report = await migrate(
      ":root {\n  --ui-radius: 0.5rem !important;\n  --dms-accent: color-mix(in srgb, red 50%, blue);\n}\n",
    );
    expect(report.moved).to.deep.equal([]);
    expect(reasonOf(report, ":root { --ui-radius }")).to.include("!important");
    expect(reasonOf(report, ":root { --dms-accent }")).to.include(
      "formula of the project's own",
    );
  });

  it("keeps a light-only value that nothing sets in dark mode, which the design would show in dark too", async () => {
    const report = await migrate(
      ":root:not(.dark) {\n  --color-brand-500: #10b981;\n}\n",
    );
    expect(
      reasonOf(report, ":root:not(.dark) { --color-brand-500 }"),
    ).to.include("light mode only");
  });

  it("keeps assistant formula copies that read different roles", async () => {
    const report = await migrate(
      `:root {\n  ${ASSISTANT_LIGHT.replaceAll("ROLE", "info")}\n}\n:root.dark {\n  ${ASSISTANT_DARK.replaceAll("ROLE", "warning")}\n}\n`,
    );
    expect(report.moved).to.deep.equal([]);
    expect(reasonOf(report, ":root { --dms-assistant-tint }")).to.include(
      "read different roles",
    );
  });

  it("keeps a light-only copy for another role, which would repaint the dark formulas it leaves out", async () => {
    const report = await migrate(
      `:root:not(.dark) {\n  ${ASSISTANT_LIGHT.replaceAll("ROLE", "info")}\n}\n`,
    );
    expect(
      reasonOf(report, ":root:not(.dark) { --dms-assistant-halo }"),
    ).to.include("pointing assistant at info would change");
  });

  it("keeps a :root copy of a light formula, which dark mode reads too in place of the dark one", async () => {
    const report = await migrate(
      `:root {\n  ${ASSISTANT_LIGHT.replaceAll("ROLE", "secondary")}\n}\n`,
    );
    expect(reasonOf(report, ":root { --dms-assistant-halo }")).to.include(
      "formula of the project's own",
    );
  });

  it("keeps ui.colors keys behind a spread and a role on an unknown palette", async () => {
    const report = await migrate("", {
      "app/app.config.ts": `const base = { success: "lime" };

export default defineDmsAppConfig({
  ui: { colors: { ...base, primary: "violet" } },
});
`,
    });
    expect(reasonOf(report, "ui.colors.primary = violet")).to.include(
      "spreads another one",
    );
    expect(readLayerFile("app/app.config.ts")).to.include('primary: "violet"');
  });

  it("keeps a role on a palette nothing declares", async () => {
    const report = await migrate("", {
      "app/app.config.ts": `export default defineDmsAppConfig({ ui: { colors: { primary: "ocean" } } });\n`,
    });
    expect(reasonOf(report, "ui.colors.primary = ocean")).to.include(
      "no stylesheet, design or Tailwind palette",
    );
  });
});

describe("migrating a theme layer: what moves", function () {
  this.timeout(OP_TIMEOUT);

  beforeEach(() => createDesignFixture());
  afterEach(() => destroyDesignFixture());

  it("drops a light-only copy of the assistant formulas for the role the input role follows already", async () => {
    const report = await migrate(
      `:root:not(.dark) {\n  ${ASSISTANT_LIGHT.replaceAll("ROLE", "secondary")}\n}\n`,
    );
    expect(
      destinationOf(report, ":root:not(.dark) { --dms-assistant-tint }"),
    ).to.equal(
      "dropped: the DMS formula reads secondary for assistant already",
    );
    expect(fs.existsSync(layerPath(STYLESHEET))).to.equal(false);
  });

  it("gives dark mode the value the cascade picked, a later :root over an earlier .dark", async () => {
    await migrate(
      ".dark {\n  --color-brand-500: #000000;\n}\n:root {\n  --color-brand-500: #10b981;\n}\n",
    );
    const { resolved } = compiledDesign();
    expect(resolved.light["--color-brand-500"]).to.equal("#10b981");
    expect(resolved.dark["--color-brand-500"]).to.equal("#10b981");
  });

  it("gives dark mode a :root.dark value over a later :root, as its specificity does", async () => {
    await migrate(
      ":root.dark {\n  --color-brand-500: #000000;\n}\n:root {\n  --color-brand-500: #10b981;\n}\n",
    );
    const { resolved } = compiledDesign();
    expect(resolved.light["--color-brand-500"]).to.equal("#10b981");
    expect(resolved.dark["--color-brand-500"]).to.equal("#000000");
  });

  it("removes an emptied rule with the comment above it, and a stylesheet left empty with its import", async () => {
    await migrate(
      "/* The brand palette. */\n:root {\n  --color-brand-500: #10b981;\n}\n",
    );
    expect(fs.existsSync(layerPath(STYLESHEET))).to.equal(false);
    expect(readLayerFile("dms.frontend.ts")).to.not.include("theme.css");
  });

  it("keeps what the rule still holds when only some of it moves", async () => {
    await migrate(
      ":root {\n  color-scheme: light dark;\n  --color-brand-500: #10b981;\n}\n",
    );
    expect(readLayerFile(STYLESHEET)).to.equal(
      ":root {\n  color-scheme: light dark;\n}\n",
    );
  });
});

describe("migrating a theme layer: fonts and an existing design", function () {
  this.timeout(OP_TIMEOUT);

  beforeEach(() => createDesignFixture());
  afterEach(() => destroyDesignFixture());

  it("copies the files of a hosted font a moved token names first into design/fonts, and leaves its faces' rules out", async () => {
    const files = Object.fromEntries(
      INTER_FILES.map((name) => [
        `public/branding/fonts/${name}`,
        `wOF2 ${name}`,
      ]),
    );
    const report = await migrate(
      `${INTER_FILES.filter((name) => name.endsWith(".woff2"))
        .map(interFace)
        .join("\n")}\n:root {\n  --font-sans: "Inter", sans-serif;\n}\n`,
      files,
    );
    expect(designFileNames("fonts")).to.deep.equal([...INTER_FILES].sort());
    expect(fs.existsSync(layerPath(STYLESHEET))).to.equal(false);
    expect(
      report.kept.filter(({ what }) => what === "font file"),
    ).to.have.length(5);
  });

  it("keeps the faces of a hosted font no moved token names first", async () => {
    const report = await migrate(
      `${interFace("inter-5.3.0-latin-wght-normal.woff2")}\n:root {\n  --font-sans: Roboto, sans-serif;\n}\n`,
      {
        "public/branding/fonts/inter-5.3.0-latin-wght-normal.woff2": "wOF2",
      },
    );
    expect(
      reasonOf(
        report,
        "@font-face Inter (inter-5.3.0-latin-wght-normal.woff2)",
      ),
    ).to.include("no font token");
    expect(readLayerFile(STYLESHEET)).to.include("@font-face");
  });

  it("lays the layer's value over the token the design already holds, which the dashboard shows today", async () => {
    writeDesignFile(
      "theme.json",
      `${JSON.stringify({ resolver: "tokens/design.resolver.json" })}\n`,
    );
    writeDesignFile(
      "tokens/design.resolver.json",
      `${JSON.stringify({
        $schema: "https://www.designtokens.org/schemas/2025.10/resolver.json",
        version: "2025.10",
        sets: { base: { sources: [{ $ref: "base.tokens.json" }] } },
        modifiers: {
          theme: {
            default: "light",
            contexts: {
              light: [{ $ref: "light.tokens.json" }],
              dark: [{ $ref: "dark.tokens.json" }],
            },
          },
        },
        resolutionOrder: [
          { $ref: "#/sets/base" },
          { $ref: "#/modifiers/theme" },
        ],
      })}\n`,
    );
    const token = (hex: string, components: number[]) => ({
      $type: "color",
      $value: { colorSpace: "srgb", components, hex },
    });
    writeDesignFile(
      "tokens/base.tokens.json",
      `${JSON.stringify({ color: { brand: { "500": token("#000000", [0, 0, 0]), "600": token("#ffffff", [1, 1, 1]) } } })}\n`,
    );
    writeDesignFile("tokens/light.tokens.json", "{}\n");
    writeDesignFile("tokens/dark.tokens.json", "{}\n");
    await migrate(":root {\n  --color-brand-500: #10b981;\n}\n");
    const { resolved } = compiledDesign();
    expect(resolved.light["--color-brand-500"]).to.equal("#10b981");
    expect(resolved.light["--color-brand-600"]).to.equal("#ffffff");
  });
});

describe("migrating a theme layer: values the design cannot hold", function () {
  this.timeout(OP_TIMEOUT);

  beforeEach(() => createDesignFixture());
  afterEach(() => destroyDesignFixture());

  it("keeps a color whose channels CSS does not read, a length in an rgb() or a saturation in px", async () => {
    const report = await migrate(
      ":root {\n  --color-brand-500: rgb(10px 0 0);\n  --color-brand-600: hsl(120 50px 40%);\n}\n",
    );
    expect(report.moved).to.deep.equal([]);
    for (const what of [
      ":root { --color-brand-500 }",
      ":root { --color-brand-600 }",
    ]) {
      expect(reasonOf(report, what)).to.include("no value of a token type");
    }
  });

  it("keeps a variable whose token path runs through another variable's token, and moves that one whole", async () => {
    const report = await migrate(
      ":root {\n  --brand: #000000;\n  --brand-500: #ffffff;\n}\n",
    );
    expect(destinationOf(report, ":root { --brand }")).to.equal(
      "tokens/base.tokens.json brand",
    );
    expect(reasonOf(report, ":root { --brand-500 }")).to.include(
      "token path is taken",
    );
    const { resolved } = compiledDesign();
    expect(resolved.light["--brand"]).to.equal("#000000");
    expect(resolved.light).to.not.have.property("--brand-500");
    expect(readLayerFile(STYLESHEET)).to.equal(
      ":root {\n  --brand-500: #ffffff;\n}\n",
    );
  });
});

describe("migrating a theme layer over a design that does not parse", function () {
  this.timeout(OP_TIMEOUT);

  beforeEach(() => createDesignFixture());
  afterEach(() => destroyDesignFixture());

  it("refuses with the design's problems and leaves the layer as it was", async () => {
    const stylesheet = ":root {\n  --color-brand-500: #10b981;\n}\n";
    writeLayer({ "dms.frontend.ts": ENTRY, [STYLESHEET]: stylesheet });
    await registerProjectLayer();
    writeDesignFile(
      "theme.json",
      `${JSON.stringify({ roles: { primary: 42 } })}\n`,
    );
    const result = await UpdateDesign({
      action: "Migrate",
      migrateThemeLayer: true,
    });
    expect(result.ok).to.equal(false);
    expect(!result.ok && result.error.code).to.equal("invalid_config");
    expect(readLayerFile(STYLESHEET)).to.equal(stylesheet);
  });
});

describe("migrating a theme layer: files outside the layer", function () {
  this.timeout(OP_TIMEOUT);

  beforeEach(() => createDesignFixture());
  afterEach(() => destroyDesignFixture());

  const PALETTE = ":root {\n  --color-brand-500: #10b981;\n}\n";

  it("keeps a stylesheet the entry imports from outside the layer and never writes it", async () => {
    writeLayerFile("../shared/theme.css", PALETTE);
    const report = await migrate("", {
      "dms.frontend.ts": `import "../shared/theme.css";\n${ENTRY}`,
    });
    expect(report.moved).to.deep.equal([]);
    expect(reasonOf(report, 'import "../shared/theme.css"')).to.include(
      "outside the layer",
    );
    expect(readLayerFile("../shared/theme.css")).to.equal(PALETTE);
    expect(readLayerFile("dms.frontend.ts")).to.include("../shared/theme.css");
  });

  it("keeps a stylesheet whose real path leaves the layer through a symlink", async () => {
    writeLayerFile("../shared/theme.css", PALETTE);
    writeLayer({ "dms.frontend.ts": ENTRY });
    fs.mkdirSync(path.dirname(layerPath(STYLESHEET)), { recursive: true });
    fs.symlinkSync(layerPath("../shared/theme.css"), layerPath(STYLESHEET));
    await registerProjectLayer();
    const report = expectOk(
      await UpdateDesign({ action: "Migrate", migrateThemeLayer: true }),
      "UpdateDesign",
    ).themeLayer;
    expect(report?.moved).to.deep.equal([]);
    expect(readLayerFile("../shared/theme.css")).to.equal(PALETTE);
    expect(fs.lstatSync(layerPath(STYLESHEET)).isSymbolicLink()).to.equal(true);
  });

  it("keeps the face of a font file that is a symlink out of public/, and copies the rest", async () => {
    const symlinked = "inter-5.3.0-latin-wght-normal.woff2";
    writeLayerFile("../secret.txt", "wOF2 not the layer's");
    writeDesignFile(`fonts/${symlinked}`, "wOF2 design");
    const report = await migrateInter(symlinked, (filePath) =>
      fs.symlinkSync(layerPath("../secret.txt"), filePath),
    );
    expect(reasonOf(report, `@font-face Inter (${symlinked})`)).to.include(
      "inside public/ by its real path",
    );
    expect(readDesignFile(`fonts/${symlinked}`)).to.equal("wOF2 design");
    expect(readLayerFile(STYLESHEET)).to.include(symlinked);
    expect(
      readDesignFile("fonts/inter-5.3.0-latin-wght-italic.woff2"),
    ).to.equal("wOF2 inter-5.3.0-latin-wght-italic.woff2");
  });

  it("keeps the face of a font file that is not a WOFF2 font", async () => {
    const text = "inter-5.3.0-latin-wght-normal.woff2";
    writeDesignFile(`fonts/${text}`, "wOF2 design");
    const report = await migrateInter(text, (filePath) =>
      fs.writeFileSync(filePath, "a text file"),
    );
    expect(reasonOf(report, `@font-face Inter (${text})`)).to.include(
      "is not a WOFF2 font",
    );
    expect(readDesignFile(`fonts/${text}`)).to.equal("wOF2 design");
    expect(readLayerFile(STYLESHEET)).to.include(text);
  });

  it("writes design/ before it edits the layer, so a crash between them leaves the values in both", async () => {
    writeLayer({ "dms.frontend.ts": ENTRY, [STYLESHEET]: PALETTE });
    await registerProjectLayer();
    const result = await UpdateDesign({
      action: "Migrate",
      migrateThemeLayer: true,
    });
    expect(result.ok).to.equal(true);
    const paths = result.ok ? result.changes.map((change) => change.path) : [];
    const layerChanges = paths.filter((filePath) =>
      filePath.startsWith(layerPath("")),
    );
    expect(layerChanges).to.have.length.greaterThan(0);
    expect(paths.slice(-layerChanges.length)).to.deep.equal(layerChanges);
  });
});

async function migrateInter(
  replaced: string,
  replace: (filePath: string) => void,
): Promise<ThemeLayerMigration> {
  const woff2 = INTER_FILES.filter((name) => name.endsWith(".woff2"));
  writeLayer({
    "dms.frontend.ts": ENTRY,
    [STYLESHEET]: `${woff2.map(interFace).join("\n")}\n:root {\n  --font-sans: "Inter", sans-serif;\n}\n`,
    ...Object.fromEntries(
      INTER_FILES.filter((name) => name !== replaced).map((name) => [
        `public/branding/fonts/${name}`,
        `wOF2 ${name}`,
      ]),
    ),
  });
  replace(layerPath(`public/branding/fonts/${replaced}`));
  await registerProjectLayer();
  const updated = expectOk(
    await UpdateDesign({ action: "Migrate", migrateThemeLayer: true }),
    "UpdateDesign",
  );
  if (updated.themeLayer === undefined) throw new Error("no migration report");
  return updated.themeLayer;
}
