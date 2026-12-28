import fs from "node:fs";
import path from "node:path";
import { expect } from "chai";
import { satisfies } from "semver";
import { z } from "zod";
import { CreateFrontendLayer } from "../../../implementations/dms-builder";
import { expectOk, type Fixture } from "./harness";
import {
  createDesignFixture,
  destroyDesignFixture,
  ENTRY_SOURCE,
  LAYER,
  layerFileNames,
  layerPath,
  OP_TIMEOUT,
  readLayerFile,
  readProjectManifest,
  readProjectManifestText,
  registerProjectLayer,
  writeLayerFile,
  writeProjectManifest,
} from "./helpers/design-harness";
import {
  discoverFrontendModule,
  installedRendererVersion,
} from "./helpers/frontend-discovery";

const UNDECLARED_ENTRY = `import path from "node:path";
import "./home";
import { AddFrontendModule } from "@antelopejs/interface-dms/page";

export function construct(): void {}

export async function start(): Promise<void> {
  await AddFrontendModule({
    name: "shop-frontend",
    sourcePath: path.join(__dirname, "../frontend-vue"),
    renderer: { name: "vue", version: "3" },
    priority: 1,
  });}
`;

const DECLARED_ENTRY = `import "./home";
import { AddFrontendModule } from "@antelopejs/interface-dms/page";
import { frontendModule } from "./frontend-module";

export function construct(): void {}

export async function start(): Promise<void> {
  await AddFrontendModule(frontendModule());
}
`;

const FRONTEND_MODULE = `import path from "node:path";
import type { FrontendModuleRegistration } from "@antelopejs/interface-dms/page";

/**
 * The project's frontend module: the backend passes it to \`AddFrontendModule\`,
 * and \`package.json\` names its compiled file as \`dmsFrontend\`, which is how
 * \`ajs dms dev\` and \`ajs dms build\` find the layer. It imports nothing at run
 * time but Node.js built-ins, because the frontend loader loads this file on
 * its own.
 */
export function frontendModule(): FrontendModuleRegistration {
  return {
    name: "shop-frontend",
    sourcePath: path.join(__dirname, "../frontend-vue"),
    renderer: { name: "vue", version: "3" },
    priority: 1,
  };
}
`;

const LayerSchema = z.object({
  engines: z.object({ "@antelopejs/dms-frontend": z.string() }),
});

let app: Fixture;

describe("creating a frontend layer", function () {
  this.timeout(OP_TIMEOUT);

  beforeEach(() => {
    app = createDesignFixture();
    app.write("home.ts", "export {};\n");
    app.write(
      "index.ts",
      'import "./home";\n\nexport function construct(): void {}\n',
    );
  });

  afterEach(() => {
    destroyDesignFixture();
  });

  it("writes a layer that holds an entry and its package.json, and nothing of the design system", async () => {
    expectOk(await CreateFrontendLayer(), "CreateFrontendLayer");
    expect(layerFileNames()).to.deep.equal(["dms.frontend.ts", "package.json"]);
    expect(readLayerFile("dms.frontend.ts")).not.to.contain('import "./');
    expect(JSON.parse(readLayerFile("package.json"))).to.deep.include({
      name: "shop-frontend",
      main: "./dms.frontend.ts",
    });
  });

  it("declares it for the frontend loader, which then finds the layer", async () => {
    expectOk(await CreateFrontendLayer(), "CreateFrontendLayer");
    expect(readProjectManifest().dmsFrontend).to.equal(
      "dist/frontend-module.js",
    );
    const found = discoverFrontendModule(app.root);
    expect(found?.name).to.equal("shop-frontend");
    expect(found?.sourcePath).to.equal(path.join(app.root, LAYER));
    expect(found?.renderer).to.deep.equal({ name: "vue", version: "3" });
    expect(found?.priority).to.equal(1);
  });

  it("registers that same declaration from start(), written as a formatter would", async () => {
    expectOk(await CreateFrontendLayer(), "CreateFrontendLayer");
    expect(app.read("frontend-module.ts")).to.equal(FRONTEND_MODULE);
    expect(app.read("index.ts")).to.equal(DECLARED_ENTRY);
  });

  it("keeps the other fields of the project's package.json and its indentation", async () => {
    writeProjectManifest({ main: "dist/index.js", scripts: { build: "tsc" } });
    expectOk(await CreateFrontendLayer(), "CreateFrontendLayer");
    const text = readProjectManifestText();
    expect(readProjectManifest()).to.deep.equal({
      name: "shop",
      version: "0.0.1",
      private: true,
      main: "dist/index.js",
      scripts: { build: "tsc" },
      dmsFrontend: "dist/frontend-module.js",
    });
    expect(text).to.match(/^ {2}"dmsFrontend": /m);
    expect(text.endsWith("}\n")).to.equal(true);
  });

  it("refuses a project whose package.json names no compiled entry, and writes nothing", async () => {
    writeProjectManifest({ main: undefined });
    const entry = app.read("index.ts");
    const result = await CreateFrontendLayer();
    expect(!result.ok && result.error.code).to.equal("unsupported");
    expect(app.read("index.ts")).to.equal(entry);
    expect(fs.existsSync(path.join(app.root, LAYER))).to.equal(false);
    expect(app.exists("frontend-module.ts")).to.equal(false);
  });

  it("refuses a barrel that already binds frontendModule, and writes nothing", async () => {
    app.write("home.ts", "export const frontendModule = 1;\n");
    app.write(
      "index.ts",
      'import { frontendModule } from "./home";\n\nexport function construct(): void {\n  frontendModule;\n}\n',
    );
    const entry = app.read("index.ts");
    const manifest = readProjectManifestText();
    const result = await CreateFrontendLayer();
    expect(!result.ok && result.error.code).to.equal("unsupported");
    expect(app.read("index.ts")).to.equal(entry);
    expect(readProjectManifestText()).to.equal(manifest);
    expect(app.exists("frontend-module.ts")).to.equal(false);
    expect(fs.existsSync(path.join(app.root, LAYER))).to.equal(false);
  });

  it("is idempotent: a second call changes no file", async () => {
    expectOk(await CreateFrontendLayer(), "CreateFrontendLayer");
    await registerProjectLayer();
    const files = ["index.ts", "frontend-module.ts"].map((name) =>
      app.read(name),
    );
    const manifest = readProjectManifestText();
    const again = await CreateFrontendLayer();
    expect(expectOk(again, "CreateFrontendLayer").name).to.equal(
      "shop-frontend",
    );
    expect(again.ok && again.changes.every(({ diff }) => diff === "")).to.equal(
      true,
    );
    expect(
      ["index.ts", "frontend-module.ts"].map((name) => app.read(name)),
    ).to.deep.equal(files);
    expect(readProjectManifestText()).to.equal(manifest);
  });
});

describe("a new frontend layer in a project as its author left it", function () {
  this.timeout(OP_TIMEOUT);

  beforeEach(() => {
    app = createDesignFixture();
    app.write("home.ts", "export {};\n");
  });

  afterEach(() => {
    destroyDesignFixture();
  });

  it("supports the dms-frontend release the DMS runs on, which refuses a layer whose range leaves it out (fails on a range that stays behind the DMS's own)", async () => {
    expectOk(await CreateFrontendLayer(), "CreateFrontendLayer");
    const version = installedRendererVersion();
    const { engines } = LayerSchema.parse(
      JSON.parse(readLayerFile("package.json")),
    );
    const range = engines["@antelopejs/dms-frontend"];
    expect(satisfies(version, range), `${version} in ${range}`).to.equal(true);
  });

  it("lays out the registration it adds to an empty start() (fails on a writer that leaves the closing brace on the statement's line)", async () => {
    app.write(
      "index.ts",
      'import "./home";\n\nexport function construct(): void {}\n\nexport function start(): void {}\n',
    );
    expectOk(await CreateFrontendLayer(), "CreateFrontendLayer");
    expect(app.read("index.ts")).to.equal(DECLARED_ENTRY);
  });

  it("reads a package.json that starts with a byte order mark, and keeps the mark (fails on a reader that takes the mark for broken JSON)", async () => {
    const file = path.join(app.root, "package.json");
    fs.writeFileSync(file, `\uFEFF${readProjectManifestText()}`);
    expectOk(await CreateFrontendLayer(), "CreateFrontendLayer");
    const text = readProjectManifestText();
    expect(text.startsWith("\uFEFF{")).to.equal(true);
    expect(JSON.parse(text.slice(1))).to.include({
      main: "dist/index.js",
      dmsFrontend: "dist/frontend-module.js",
    });
  });
});

describe("a layer registered at run time that no package.json declares", function () {
  this.timeout(OP_TIMEOUT);

  beforeEach(async () => {
    app = createDesignFixture();
    writeLayerFile("dms.frontend.ts", ENTRY_SOURCE);
    await registerProjectLayer();
    app.write("home.ts", "export {};\n");
    app.write("index.ts", UNDECLARED_ENTRY);
  });

  afterEach(() => {
    destroyDesignFixture();
  });

  it("is not found by the frontend loader", () => {
    expect(discoverFrontendModule(app.root)).to.equal(undefined);
  });

  it("is repaired by CreateFrontendLayer: the declaration is written and the layer is found", async () => {
    expectOk(await CreateFrontendLayer(), "CreateFrontendLayer");
    expect(app.read("frontend-module.ts")).to.equal(FRONTEND_MODULE);
    expect(app.read("index.ts")).to.equal(DECLARED_ENTRY);
    expect(readProjectManifest().dmsFrontend).to.equal(
      "dist/frontend-module.js",
    );
    expect(discoverFrontendModule(app.root)?.sourcePath).to.equal(
      path.join(app.root, LAYER),
    );
  });

  for (const [imports, sourcePath] of [
    ['import { join } from "node:path";', 'join(__dirname, "../frontend-vue")'],
    [
      'import { join as at, sep } from "node:path";\n\nexport const SEPARATOR = sep;',
      'at(__dirname, "../frontend-vue")',
    ],
    [
      'import path, { join } from "node:path";',
      'path.resolve(join(__dirname, "../frontend-vue"))',
    ],
  ]) {
    it(`carries into the frontend module what its path takes from ${JSON.stringify(imports)} (fails on a builder that carries a default import alone)`, async () => {
      app.write(
        "index.ts",
        UNDECLARED_ENTRY.replace(
          'import path from "node:path";',
          imports,
        ).replace('path.join(__dirname, "../frontend-vue")', sourcePath),
      );
      expectOk(await CreateFrontendLayer(), "CreateFrontendLayer");
      expect(app.read("frontend-module.ts")).to.include(sourcePath);
      expect(discoverFrontendModule(app.root)?.sourcePath).to.equal(
        path.join(app.root, LAYER),
      );
    });
  }

  it("leaves the layer's own files alone", async () => {
    expectOk(await CreateFrontendLayer(), "CreateFrontendLayer");
    expect(readLayerFile("dms.frontend.ts")).to.equal(ENTRY_SOURCE);
  });

  it("repairs once: a second call changes nothing", async () => {
    expectOk(await CreateFrontendLayer(), "CreateFrontendLayer");
    const again = await CreateFrontendLayer();
    expectOk(again, "CreateFrontendLayer");
    expect(again.ok && again.changes).to.deep.equal([]);
  });

  it("declares a module the project already wrote, and writes nothing else", async () => {
    app.write("frontend-module.ts", FRONTEND_MODULE);
    app.write("index.ts", DECLARED_ENTRY);
    expectOk(await CreateFrontendLayer(), "CreateFrontendLayer");
    expect(app.read("frontend-module.ts")).to.equal(FRONTEND_MODULE);
    expect(app.read("index.ts")).to.equal(DECLARED_ENTRY);
    expect(readProjectManifest().dmsFrontend).to.equal(
      "dist/frontend-module.js",
    );
  });

  it("refuses a registration it does not recognize, and changes nothing", async () => {
    const entry = `import { AddFrontendModule } from "@antelopejs/interface-dms/page";\n\nexport async function start(): Promise<void> {\n  await AddFrontendModule({ name: "x", sourcePath: "/elsewhere", renderer: { name: "vue", version: "3" } });\n}\n`;
    app.write("index.ts", entry);
    const result = await CreateFrontendLayer();
    expect(!result.ok && result.error.code).to.equal("unsupported");
    expect(app.read("index.ts")).to.equal(entry);
    expect(readProjectManifest().dmsFrontend).to.equal(undefined);
  });
});

describe("a layer that is declared", function () {
  this.timeout(OP_TIMEOUT);

  afterEach(() => {
    destroyDesignFixture();
  });

  it("is returned unchanged", async () => {
    app = createDesignFixture();
    writeLayerFile("dms.frontend.ts", ENTRY_SOURCE);
    await registerProjectLayer();
    writeProjectManifest({ dmsFrontend: "dist/frontend-module.js" });
    const result = await CreateFrontendLayer();
    expect(expectOk(result, "CreateFrontendLayer").sourcePath).to.equal(
      layerPath(""),
    );
    expect(result.ok && result.changes).to.deep.equal([]);
  });
});
