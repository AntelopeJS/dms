import path from "node:path";
import { setBuilderConfig } from "../../../config";
import {
  CreateCategory,
  CreateLocalModule,
} from "../../../implementations/dms-builder";
import { createFixture, destroyFixture, expectOk } from "./harness";

const OP_TIMEOUT = 60_000;

describe("a builder.projectRoot written with a trailing slash or `..` names the same project (fails on a root compared as it is written)", function () {
  this.timeout(OP_TIMEOUT);

  afterEach(destroyFixture);

  for (const [title, spelled] of [
    ["a trailing slash", (root: string) => `${root}/`],
    ["`..`", (root: string) => `${root}/../${path.basename(root)}`],
  ] as const) {
    it(`takes a new module and the project's own by name, with ${title}`, async () => {
      const app = createFixture({ modules: ["erp"] });
      setBuilderConfig({ projectRoot: spelled(app.root) });
      expectOk(
        await CreateLocalModule("reports", "modules/reports"),
        "CreateLocalModule",
      );
      expectOk(
        await CreateCategory({
          name: "shop",
          displayName: "Shop",
          module: "app",
        }),
        "CreateCategory",
      );
    });
  }
});
