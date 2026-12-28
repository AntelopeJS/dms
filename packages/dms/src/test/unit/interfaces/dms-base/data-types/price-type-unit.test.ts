import { DefaultDataTypes } from "@antelopejs/interface-dms/base/data-types/default-types";
import { expect } from "chai";

const accepts = (type: DefaultDataTypes.NumberType, value: number) =>
  type.getValidation().safeParse(value).success;

const inputOptions = (type: DefaultDataTypes.PriceType) =>
  type.inputComponent().options;

describe("[unit] interfaces/dms-base/data-types/default-types — PriceType unit", () => {
  it("stores whole minor units when the unit is left out: refuses 12.5, accepts 1250", () => {
    const type = new DefaultDataTypes.PriceType();
    expect(accepts(type, 12.5)).to.equal(false);
    expect(accepts(type, 1250)).to.equal(true);
  });

  it("tells a fraction of a minor unit with the too_many_decimals field error", () => {
    const result = new DefaultDataTypes.PriceType()
      .getValidation()
      .safeParse(12.5);
    expect(result.success).to.equal(false);
    expect(result.error?.issues.map((issue) => issue.message)).to.include(
      "$dms.field_errors.too_many_decimals",
    );
  });

  it("refuses a fraction of a minor unit when the unit is stated minor", () => {
    const type = new DefaultDataTypes.PriceType({ unit: "minor" });
    expect(accepts(type, 12.5)).to.equal(false);
    expect(accepts(type, 1250)).to.equal(true);
  });

  it("counts min and max in minor units", () => {
    const type = new DefaultDataTypes.PriceType({ min: 100, max: 5000 });
    expect(accepts(type, 99)).to.equal(false);
    expect(accepts(type, 100)).to.equal(true);
    expect(accepts(type, 5000)).to.equal(true);
    expect(accepts(type, 5001)).to.equal(false);
  });

  it("keeps accepting decimals when the unit is major, as before", () => {
    const type = new DefaultDataTypes.PriceType({ unit: "major" });
    expect(accepts(type, 12.345)).to.equal(true);
    expect(accepts(type, 12.5)).to.equal(true);
    expect(accepts(type, -0.01)).to.equal(false);
  });

  it("counts min and max in the main unit when the unit is major", () => {
    const type = new DefaultDataTypes.PriceType({
      unit: "major",
      min: 1,
      max: 50,
    });
    expect(accepts(type, 0.99)).to.equal(false);
    expect(accepts(type, 1.5)).to.equal(true);
    expect(accepts(type, 50.01)).to.equal(false);
  });

  it("steps by one minor unit by default and by a cent of the main unit in major", () => {
    expect(inputOptions(new DefaultDataTypes.PriceType())).to.deep.include({
      step: 1,
    });
    expect(
      inputOptions(new DefaultDataTypes.PriceType({ unit: "major" })),
    ).to.deep.include({ step: 0.01 });
  });

  it("keeps a step the column states", () => {
    expect(
      inputOptions(new DefaultDataTypes.PriceType({ step: 50 })),
    ).to.deep.include({ step: 50 });
  });

  it("hands its input the unit it resolved, minor when left out", () => {
    expect(inputOptions(new DefaultDataTypes.PriceType())).to.deep.include({
      unit: "minor",
    });
    expect(
      inputOptions(new DefaultDataTypes.PriceType({ unit: "major" })),
    ).to.deep.include({ unit: "major" });
  });

  it("hands its input the unit next to the currency it states", () => {
    expect(
      inputOptions(new DefaultDataTypes.PriceType({ currency: "JPY" })),
    ).to.deep.include({ unit: "minor", currency: "JPY" });
  });
});

describe("[unit] interfaces/dms-base/data-types/default-types — an option given as undefined", () => {
  it("keeps the default bounds and step (fails when undefined replaces them)", () => {
    const price = new DefaultDataTypes.PriceType({
      min: undefined,
      step: undefined,
    });
    expect(accepts(price, -5)).to.equal(false);
    expect(inputOptions(price)).to.deep.include({ min: 0, step: 1 });

    const share = new DefaultDataTypes.PercentageType({
      min: undefined,
      max: undefined,
    });
    expect(accepts(share, -5)).to.equal(false);
    expect(accepts(share, 5)).to.equal(false);
    expect(accepts(share, 0.5)).to.equal(true);
  });
});
