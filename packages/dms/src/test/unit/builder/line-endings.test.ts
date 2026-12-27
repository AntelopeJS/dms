import fs from "node:fs";
import path from "node:path";
import { expect } from "chai";
import {
  AddModule,
  CreateFrontendLayer,
} from "../../../implementations/dms-builder";
import { expectOk, type Fixture } from "./harness";
import {
  createDesignFixture,
  destroyDesignFixture,
  OP_TIMEOUT,
} from "./helpers/design-harness";
import { projectFile } from "./helpers/project-files";

const BARE_LINE_FEED = /(?<!\r)\n/;

let app: Fixture;

function writeCrlf(name: string, text: string): void {
  fs.writeFileSync(path.join(app.root, name), text.replaceAll("\n", "\r\n"));
}

describe("the project's own files the builder adds lines to", function () {
  this.timeout(OP_TIMEOUT);

  beforeEach(() => {
    app = createDesignFixture();
  });

  afterEach(destroyDesignFixture);

  it("keep CRLF in the configuration and .env.example (fails on a writer that ends its own lines with LF)", async () => {
    writeCrlf(
      "antelope.config.ts",
      "export default {\n  modules: {\n    app: {},\n  },\n};\n",
    );
    writeCrlf(".env.example", "A=\n");
    expectOk(
      await AddModule("erp", {
        source: { type: "package", package: "erp", version: "1.0.0" },
        env: { url: "ERP_URL" },
      }),
      "AddModule",
    );
    const config = projectFile(app.root, "antelope.config.ts");
    expect(config).to.include("loadEnvFile").and.to.include("erp");
    expect(config).to.not.match(BARE_LINE_FEED);
    expect(projectFile(app.root, ".env.example")).to.equal(
      "A=\r\nERP_URL=\r\n",
    );
  });

  it("keep CRLF in package.json (fails on a manifest printed again with LF)", async () => {
    writeCrlf(
      "package.json",
      '{\n  "name": "shop",\n  "main": "dist/index.js"\n}\n',
    );
    expectOk(await CreateFrontendLayer(), "CreateFrontendLayer");
    const manifest = projectFile(app.root, "package.json");
    expect(manifest).to.include("dmsFrontend");
    expect(manifest).to.not.match(BARE_LINE_FEED);
  });
});
