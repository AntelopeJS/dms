import { expect } from "chai";
import {
  ConfigureField,
  CreateResource,
} from "../../../implementations/dms-builder";
import {
  createFixture,
  destroyFixture,
  expectOk,
  type Fixture,
} from "./harness";

const OP_TIMEOUT = 60_000;
const DATA_API_FILE = "ledger/data-api.ts";

let app: Fixture;

describe("a price field configured again keeps the unit its code states", () => {
  beforeEach(async function () {
    this.timeout(120_000);
    app = createFixture();
    expectOk(
      await CreateResource({
        name: "ledger",
        fields: [
          {
            name: "total",
            dataType: {
              $dataType: "price",
              config: { unit: "major", currency: "EUR" },
            },
          },
        ],
      }),
      "CreateResource",
    );
  });

  afterEach(() => destroyFixture());

  it("keeps major when a patch writes the price again without a unit (fails when the patch resets it to minor)", async function () {
    this.timeout(OP_TIMEOUT);
    expectOk(
      await ConfigureField("ledger#total", {
        dataType: { $dataType: "price", config: { currency: "USD" } },
      }),
      "ConfigureField",
    );
    expect(app.read(DATA_API_FILE)).to.contain(
      'PriceType({ unit: "major", currency: "USD" })',
    );
  });

  it("writes the unit a patch states (fails when the old unit wins over the new one)", async function () {
    this.timeout(OP_TIMEOUT);
    expectOk(
      await ConfigureField("ledger#total", {
        dataType: { $dataType: "price", config: { unit: "minor" } },
      }),
      "ConfigureField",
    );
    expect(app.read(DATA_API_FILE)).to.contain('PriceType({ unit: "minor" })');
  });
});
