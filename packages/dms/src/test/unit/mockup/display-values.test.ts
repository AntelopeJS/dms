import { expect } from "chai";
import { displayValuesDataType } from "../../../mockup/display-values";

describe("[unit] mockup display values: the data type a price display writes", () => {
  it("states the unit of a price, minor when the display leaves it out (fails when the unit is dropped, so the startup warning fires)", () => {
    expect(displayValuesDataType({ kind: "price" })).to.deep.equal({
      $dataType: "price",
      config: { unit: "minor" },
    });
    expect(
      displayValuesDataType({ kind: "price", currency: "USD" }),
    ).to.deep.equal({
      $dataType: "price",
      config: { currency: "USD", unit: "minor" },
    });
  });

  it("keeps the unit a price display states (fails when major is rewritten to minor)", () => {
    expect(
      displayValuesDataType({ kind: "price", currency: "EUR", unit: "major" }),
    ).to.deep.equal({
      $dataType: "price",
      config: { currency: "EUR", unit: "major" },
    });
  });
});
