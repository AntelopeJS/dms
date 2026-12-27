import { expect } from "chai";
import {
  CreateCategory,
  CreatePage,
  DeletePage,
  ListPages,
} from "../../../implementations/dms-builder";
import {
  createFixture,
  destroyFixture,
  expectOk,
  type Fixture,
} from "./harness";
import { directoryTree } from "./helpers/file-text";
import { onFullDisk } from "./helpers/full-disk";

let app: Fixture;

async function createPage(name: string) {
  return CreatePage({
    name,
    displayName: name,
    description: "A page.",
    category: "pages.shop",
  });
}

async function failureOf<Result>(run: () => Promise<Result>): Promise<string> {
  let failure = "";
  await onFullDisk("index.ts", async () => {
    try {
      await run();
    } catch (error) {
      failure = String(error);
    }
  });
  return failure;
}

/** The app's files, with the text of the entry that exports them. */
function sources() {
  return {
    files: directoryTree(`${app.root}/src`),
    entry: app.read("index.ts"),
  };
}

describe("an operation whose last write fails leaves the sources as they were (fails on a write that keeps the files it already changed, whose import of a deleted page then fails every later edit)", function () {
  this.timeout(120_000);

  before(async () => {
    app = createFixture();
    expectOk(
      await CreateCategory({ name: "shop", displayName: "Shop" }),
      "CreateCategory",
    );
    expectOk(await createPage("orders"), "CreatePage");
  });

  after(destroyFixture);

  it("keeps a page whose export could not be removed, and deletes it on the next call", async () => {
    const before = sources();
    expect(await failureOf(() => DeletePage("/shop/orders"))).to.include(
      "ENOSPC",
    );
    expect(sources()).to.deep.equal(before);
    expect((await ListPages()).map(({ ref }) => ref)).to.deep.equal([
      "/shop/orders",
    ]);
    expectOk(await DeletePage("/shop/orders"), "DeletePage");
    expect(sources().entry).to.not.include("orders");
  });

  it("leaves no file of a page whose export could not be added, and creates it on the next call", async () => {
    const before = sources();
    expect(await failureOf(() => createPage("clients"))).to.include("ENOSPC");
    expect(sources()).to.deep.equal(before);
    expectOk(await createPage("clients"), "CreatePage");
    expect(sources().entry).to.include("clients");
  });
});
