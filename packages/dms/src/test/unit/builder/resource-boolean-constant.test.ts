import { expect } from "chai";
import {
  CreateResource,
  GetResourceStructure,
} from "../../../implementations/dms-builder";
import {
  createFixture,
  destroyFixture,
  expectOk,
  type Fixture,
} from "./harness";

const MODEL_FILE = "order/data-api.ts";

let app: Fixture;

describe("a column option written as a boolean constant", () => {
  before(async function () {
    this.timeout(120_000);
    app = createFixture();
    expectOk(
      await CreateResource({
        name: "order",
        displayName: "Order",
        fields: [
          {
            name: "status",
            label: "Status",
            dataType: { $dataType: "string" },
            filterable: true,
          },
        ],
      }),
      "CreateResource",
    );
  });

  after(() => destroyFixture());

  it("reads as the value the constant holds", async function () {
    this.timeout(60_000);
    const source = app.read(MODEL_FILE);
    expect(source).to.contain("filterable: true");
    app.write(
      MODEL_FILE,
      `const IS_FILTERABLE = true;\n${source.replace("filterable: true", "filterable: IS_FILTERABLE")}`,
    );
    const structure = expectOk(
      await GetResourceStructure("order"),
      "GetResourceStructure",
    );
    const status = structure.fields.find((field) => field.name === "status");
    expect(status?.filterable).to.equal(true);
  });
});
