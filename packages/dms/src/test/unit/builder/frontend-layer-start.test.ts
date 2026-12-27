import { expect } from "chai";
import { CreateFrontendLayer } from "../../../implementations/dms-builder";
import {
  createDesignFixture,
  destroyDesignFixture,
  OP_TIMEOUT,
} from "./helpers/design-harness";

const LIFECYCLE =
  "export async function start(): Promise<void> {\n  await Promise.resolve();\n}\n";

describe("creating a frontend layer in a project whose start() comes from another file (fails on a builder that writes a second start(), which replaces the project's own without an error)", function () {
  this.timeout(OP_TIMEOUT);

  afterEach(destroyDesignFixture);

  for (const entry of [
    'export * from "./lifecycle";\n',
    'export { start } from "./lifecycle";\n',
    'import { start } from "./lifecycle";\n\nexport { start };\n',
  ]) {
    it(`refuses ${JSON.stringify(entry)} and writes nothing`, async () => {
      const app = createDesignFixture();
      app.write("lifecycle.ts", LIFECYCLE);
      app.write("index.ts", entry);
      const result = await CreateFrontendLayer();
      expect(app.read("index.ts")).to.equal(entry);
      expect(!result.ok && result.error.code).to.equal("unsupported");
      expect(JSON.stringify(result)).to.include(
        "takes start() from another file",
      );
      expect(app.exists("frontend-module.ts")).to.equal(false);
    });
  }
});
