import { expect } from "chai";
import {
  CreateCategory,
  CreatePage,
} from "../../../implementations/dms-builder";
import { createFixture, destroyFixture, expectOk } from "./harness";

describe("a category and a page whose name starts with a digit, which their contract allows: the constant and the class named after them must still be identifiers", () => {
  before(() => createFixture());

  after(() => destroyFixture());

  it("creates the category 2024 and the page 404 in it", async function () {
    this.timeout(60_000);
    const { ref: category } = expectOk(
      await CreateCategory({ name: "2024", displayName: "2024" }),
      "CreateCategory",
    );

    const { ref } = expectOk(
      await CreatePage({ name: "404", displayName: "Not found", category }),
      "CreatePage",
    );

    expect(ref).to.equal("/2024/404");
  });
});
