import { expect } from "chai";
import {
  CreateCategory,
  CreatePage,
  CreateResource,
} from "../../../implementations/dms-builder";
import { createFixture, destroyFixture, expectOk } from "./harness";

describe("a category, a page and a resource whose name starts with a digit, which their contract allows: the constant and the class named after them must still be identifiers", () => {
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

  it("creates the resource 2fa code", async function () {
    this.timeout(60_000);
    const { ref } = expectOk(
      await CreateResource({
        name: "2fa code",
        fields: [{ name: "digits", dataType: { $dataType: "string" } }],
      }),
      "CreateResource",
    );

    expect(ref).to.equal("2fa-code");
  });
});
