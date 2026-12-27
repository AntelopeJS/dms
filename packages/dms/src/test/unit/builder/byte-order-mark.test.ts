import fs from "node:fs";
import path from "node:path";
import { expect } from "chai";
import {
  CreateCategory,
  CreatePage,
} from "../../../implementations/dms-builder";
import {
  createFixture,
  destroyFixture,
  expectOk,
  type Fixture,
} from "./harness";

const BYTE_ORDER_MARK = "﻿";
const OP_TIMEOUT = 60_000;

let app: Fixture;

function marks(text: string): number {
  return text.split(BYTE_ORDER_MARK).length - 1;
}

async function createPages(...names: string[]): Promise<void> {
  for (const name of names) {
    expectOk(
      await CreatePage({ name, displayName: name, category: "pages.shop" }),
      `CreatePage ${name}`,
    );
  }
}

describe("editing a source that starts with a byte order mark (fails on a builder that reads the mark as code)", function () {
  this.timeout(OP_TIMEOUT);

  beforeEach(async () => {
    app = createFixture();
    app.write("index.ts", `${BYTE_ORDER_MARK}export {};\n`);
    expectOk(
      await CreateCategory({ name: "shop", displayName: "Shop" }),
      "CreateCategory",
    );
  });

  after(destroyFixture);

  it("keeps the one mark, however many pages the entry gets", async () => {
    await createPages("one", "two", "three");
    expect(app.read("index.ts").startsWith(BYTE_ORDER_MARK)).to.equal(true);
    expect(marks(app.read("index.ts"))).to.equal(1);
  });

  it("is not refused as stale once the builder has read the project again", async () => {
    fs.appendFileSync(path.join(app.root, "tsconfig.json"), "\n");
    await createPages("one", "two");
    expect(app.read("index.ts").startsWith(BYTE_ORDER_MARK)).to.equal(true);
    expect(marks(app.read("index.ts"))).to.equal(1);
  });
});
