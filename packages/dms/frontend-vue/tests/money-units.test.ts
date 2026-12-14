/**
 * An amount moves between minor units (cents) and the main unit of its
 * currency by shifting decimal digits, never by multiplying: `12.34 * 100`
 * is `1233.9999999999998`, which a whole-number check would refuse. An amount
 * with more decimals than its currency allows stays a fraction of a minor
 * unit, so it is refused instead of rounded.
 *
 * @packageDocumentation
 */
import { describe, expect, it } from "vitest";
import {
  amountInMajorUnit,
  currencyCodeOf,
  currencyDecimals,
  majorToMinor,
  minorToMajor,
  moneyUnitOf,
} from "../layers/dms-core/app/utils/money";

describe("currencyDecimals", () => {
  it("reads the decimals of the currency's own main unit", () => {
    expect(currencyDecimals("EUR")).toBe(2);
    expect(currencyDecimals("JPY")).toBe(0);
    expect(currencyDecimals("KWD")).toBe(3);
    expect(currencyDecimals("usd")).toBe(2);
  });

  it("counts two for a code that names no currency", () => {
    expect(currencyDecimals(undefined)).toBe(2);
    expect(currencyDecimals("dollars")).toBe(2);
    expect(currencyDecimals("")).toBe(2);
  });
});

describe("currencyCodeOf", () => {
  it("keeps an ISO code upper-cased and falls back on anything else", () => {
    expect(currencyCodeOf("gbp", "EUR")).toBe("GBP");
    expect(currencyCodeOf("dollars", "EUR")).toBe("EUR");
    expect(currencyCodeOf(undefined, "USD")).toBe("USD");
  });
});

describe("moneyUnitOf", () => {
  it("makes minor units the default", () => {
    expect(moneyUnitOf(undefined)).toBe("minor");
    expect(moneyUnitOf("minor")).toBe("minor");
    expect(moneyUnitOf("major")).toBe("major");
  });
});

describe("minorToMajor and majorToMinor", () => {
  it("shift digits where a float product drifts", () => {
    expect(1.15 * 100).not.toBe(115);
    expect(0.07 * 100).not.toBe(7);
    expect(majorToMinor(12.34, 2)).toBe(1234);
    expect(majorToMinor(0.07, 2)).toBe(7);
    expect(majorToMinor(1.15, 2)).toBe(115);
    expect(majorToMinor(4.35, 2)).toBe(435);
    expect(minorToMajor(1234, 2)).toBe(12.34);
    expect(minorToMajor(7, 2)).toBe(0.07);
  });

  it("follow the decimals of the currency", () => {
    expect(minorToMajor(1234, 0)).toBe(1234);
    expect(majorToMinor(1234, 0)).toBe(1234);
    expect(minorToMajor(1234, 3)).toBe(1.234);
    expect(majorToMinor(1.234, 3)).toBe(1234);
  });

  it("keep an amount with too many decimals as a fraction of a minor unit", () => {
    expect(majorToMinor(12.345, 2)).toBe(1234.5);
    expect(Number.isInteger(majorToMinor(12.345, 2))).toBe(false);
    expect(majorToMinor(12.5, 0)).toBe(12.5);
    expect(minorToMajor(1234.5, 2)).toBe(12.345);
  });

  it("shift a number written with an exponent", () => {
    expect(majorToMinor(1e-7, 2)).toBe(1e-5);
    expect(minorToMajor(1.5e21, 2)).toBe(1.5e19);
  });

  it("leave a value that is no finite number as it is", () => {
    expect(minorToMajor(Number.NaN, 2)).toBeNaN();
    expect(majorToMinor(Number.POSITIVE_INFINITY, 2)).toBe(
      Number.POSITIVE_INFINITY,
    );
  });
});

describe("amountInMajorUnit", () => {
  it("reads a stored amount in the main unit of its currency", () => {
    expect(amountInMajorUnit(1234, "minor", "EUR")).toBe(12.34);
    expect(amountInMajorUnit(1234, undefined, "EUR")).toBe(12.34);
    expect(amountInMajorUnit(1234, "minor", "JPY")).toBe(1234);
    expect(amountInMajorUnit(1234, "minor", "KWD")).toBe(1.234);
    expect(amountInMajorUnit(12.34, "major", "EUR")).toBe(12.34);
  });
});
