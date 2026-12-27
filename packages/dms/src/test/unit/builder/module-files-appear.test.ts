import fs from "node:fs";
import path from "node:path";
import { expect } from "chai";
import { CreateCategory } from "../../../implementations/dms-builder";
import {
  createFixture,
  destroyFixture,
  expectOk,
  type Fixture,
} from "./harness";

const OP_TIMEOUT = 60_000;

let app: Fixture;

function createIn(module: string) {
  return CreateCategory({
    name: `${module}-pages`,
    displayName: "ERP",
    module,
  });
}

describe("a module whose files appear after its entry, such as one a `git checkout` brings (fails on a module list kept until the configuration changes)", function () {
  this.timeout(OP_TIMEOUT);

  after(destroyFixture);

  it("is refused while it has no src/index.ts, and written into once it has", async () => {
    app = createFixture({ modules: ["erp"] });
    const src = path.join(app.root, "modules/erp/src");
    fs.rmSync(src, { recursive: true });
    expectOk(await createIn("app"), "CreateCategory in the project");
    expect((await createIn("erp")).ok).to.equal(false);
    fs.mkdirSync(src);
    fs.writeFileSync(path.join(src, "index.ts"), "export {};\n");
    expectOk(await createIn("erp"), "CreateCategory");
  });
});
