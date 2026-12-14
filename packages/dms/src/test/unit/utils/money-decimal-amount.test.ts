import { expect } from "chai";
import {
  DecimalAmountError,
  decimalAsMinorUnits,
  minorUnitsAsDecimal,
} from "../../../utils";

function faultOf(text: string, currency: string) {
  try {
    decimalAsMinorUnits(text, currency);
  } catch (error) {
    if (error instanceof DecimalAmountError) {
      return { fault: error.fault, decimals: error.decimals };
    }
    throw error;
  }
  return undefined;
}

describe("decimalAsMinorUnits: an amount in the main unit of a currency as whole minor units", () => {
  it("shifts the digits of the text instead of multiplying a float: 1.15 is 115 and 0.29 is 29, not 114.99999999999999 and 28.999999999999996", () => {
    expect(decimalAsMinorUnits("12.34", "EUR")).to.equal(1234);
    expect(decimalAsMinorUnits("1.15", "EUR")).to.equal(115);
    expect(decimalAsMinorUnits("0.29", "EUR")).to.equal(29);
  });

  it("reads a whole number, a short fraction and a sign in the decimals of the currency", () => {
    expect(decimalAsMinorUnits("12", "EUR")).to.equal(1200);
    expect(decimalAsMinorUnits("12.5", "EUR")).to.equal(1250);
    expect(decimalAsMinorUnits("1500", "JPY")).to.equal(1500);
    expect(decimalAsMinorUnits("1.234", "KWD")).to.equal(1234);
    expect(decimalAsMinorUnits("-0.05", "EUR")).to.equal(-5);
  });

  it("refuses more fraction digits than the currency has, zeros included, instead of rounding", () => {
    expect(faultOf("12.345", "EUR")).to.deep.equal({
      fault: "too_many_decimals",
      decimals: 2,
    });
    expect(faultOf("12.340", "EUR")).to.deep.equal({
      fault: "too_many_decimals",
      decimals: 2,
    });
    expect(faultOf("12.5", "JPY")).to.deep.equal({
      fault: "too_many_decimals",
      decimals: 0,
    });
  });

  it("refuses a text that is no plain decimal, and an amount no safe integer holds", () => {
    for (const text of ["", "abc", "1e3", "1,5", ".5", "12.", "1 000"]) {
      expect(faultOf(text, "EUR"), text).to.have.property(
        "fault",
        "not_a_decimal",
      );
    }
    expect(faultOf("90071992547410", "EUR")).to.have.property(
      "fault",
      "out_of_range",
    );
  });

  it("is the inverse of minorUnitsAsDecimal over what the export writes", () => {
    for (const [minor, currency] of [
      [1234, "EUR"],
      [5, "EUR"],
      [0, "EUR"],
      [1500, "JPY"],
      [1234, "KWD"],
      [-99, "EUR"],
    ] as const) {
      expect(
        decimalAsMinorUnits(minorUnitsAsDecimal(minor, currency), currency),
      ).to.equal(minor);
    }
  });
});
