import { expect } from "chai";
import { CreateFrontendLayer } from "../../../implementations/dms-builder";
import { expectOk } from "./harness";
import {
  createDesignFixture,
  destroyDesignFixture,
  OP_TIMEOUT,
} from "./helpers/design-harness";

const PAGE = '"@antelopejs/interface-dms/page"';

function registering(importClause: string, callee: string): string {
  return `import ${importClause} from ${PAGE};\n\nexport async function start(): Promise<void> {\n  await ${callee}({ name: "web", sourcePath: "/web", renderer: { name: "vue", version: "3" } });\n}\n`;
}

describe("creating a frontend layer beside any import of the page interface (fails on a builder that knows AddFrontendModule by its plain name only)", function () {
  this.timeout(OP_TIMEOUT);

  afterEach(destroyDesignFixture);

  for (const [importClause, callee] of [
    ["* as page", "page.AddFrontendModule"],
    ["{ AddFrontendModule as add }", "add"],
  ]) {
    it(`refuses a layer registered through ${callee}, and writes nothing`, async () => {
      const app = createDesignFixture();
      const entry = registering(importClause, callee);
      app.write("index.ts", entry);
      const result = await CreateFrontendLayer();
      expect(!result.ok && result.error.code).to.equal("unsupported");
      expect(JSON.stringify(result)).to.include(
        "registers a frontend module the builder cannot rewrite",
      );
      expect(app.read("index.ts")).to.equal(entry);
    });
  }

  it("adds AddFrontendModule to an import whose list holds a line comment (fails on a writer that throws there)", async () => {
    const app = createDesignFixture();
    app.write(
      "index.ts",
      `import {\n  pagesCategory, // the root\n} from ${PAGE};\n\nexport const roots = [pagesCategory];\n`,
    );
    expectOk(await CreateFrontendLayer(), "CreateFrontendLayer");
    expect(app.read("index.ts"))
      .to.include("pagesCategory, // the root")
      .and.to.include("  AddFrontendModule,\n")
      .and.to.include("await AddFrontendModule(frontendModule());");
  });

  it("imports AddFrontendModule on its own beside a namespace import", async () => {
    const app = createDesignFixture();
    const own = `import * as page from ${PAGE};\n`;
    app.write(
      "index.ts",
      `${own}\nexport const roots = [page.pagesCategory];\n`,
    );
    expectOk(await CreateFrontendLayer(), "CreateFrontendLayer");
    expect(app.read("index.ts"))
      .to.include(own)
      .and.to.include(`import { AddFrontendModule } from ${PAGE};`)
      .and.to.include("await AddFrontendModule(frontendModule());");
  });
});
