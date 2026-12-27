import { describe, expect, it } from "vitest";
import {
  formatValue,
  formatValueParts,
} from "../layers/dms-ui/app/composables/chart/formatValue";
import type {
  ValuePrecision,
  ValueFormat,
} from "../layers/dms-ui/app/composables/chart/types";

const major = (precision?: ValuePrecision) => ({
  precision,
  unit: "major" as const,
});

describe("chart value precision", () => {
  it("preserves all legacy defaults", () => {
    expect(formatValue(9.39, "currency", "fr-FR", "EUR", major())).toBe("9 €");
    expect(formatValue(9.3912)).toBe("9.391");
    expect(formatValue(9.39, "percent")).toBe("9.4%");
    expect(formatValue(1234, "compact")).toBe("1.2K");
  });

  it.each(["fr-FR", "en-GB", "ja-JP", "ar-KW"])(
    "uses native currency digits in %s",
    (locale) => {
      for (const currency of ["EUR", "JPY", "KWD"]) {
        for (const value of [9.391, 0, -9.391]) {
          const expected = new Intl.NumberFormat(locale, {
            style: "currency",
            currency,
          }).format(value);
          expect(
            formatValue(value, "currency", locale, currency, major("native")),
          ).toBe(expected);
        }
      }
    },
  );

  it.each<ValueFormat>(["number", "currency", "percent", "compact"])(
    "supports fixed precision for %s",
    (format) => {
      expect(formatValue(9.3, format, "en", "JPY", major(2))).toContain("9.30");
      expect(formatValue(9.3, format, "en", "KWD", major(0))).not.toContain(
        ".",
      );
    },
  );

  it("keeps a bare precision as the fifth argument", () => {
    expect(formatValue(9.3, "number", "en", "EUR", 2)).toBe("9.30");
    expect(formatValue(9.3, "percent", "en", "EUR", 0)).toBe("9%");
  });

  it("keeps KPI parts aligned with full strings and unit placement", () => {
    expect(
      formatValueParts(9.39, "currency", "fr-FR", "EUR", major("native")),
    ).toEqual({ value: "9,39", unit: "€", unitIsPrefix: false });
    expect(
      formatValueParts(9.39, "currency", "en-US", "EUR", major(3)),
    ).toEqual({
      value: "9.390",
      unit: "€",
      unitIsPrefix: true,
    });
    expect(formatValueParts(9.3, "number", "fr-FR", "EUR", 2).value).toBe(
      "9,30",
    );
  });

  it.each<[ValueFormat, string, string]>([
    ["currency", "en-US", "-€1,234"],
    ["currency", "ja-JP", "-€1,234"],
    ["currency", "nl-NL", "€-1.234"],
    ["currency", "fr-FR", "-1\u202F234€"],
    ["compact", "en-US", "-1.2K"],
  ])(
    "splits a negative %s in %s where the locale writes its unit",
    (format, locale, written) => {
      const { value, unit, unitIsPrefix } = formatValueParts(
        -1234,
        format,
        locale,
        "EUR",
        { unit: "major" },
      );
      expect(unitIsPrefix ? unit + value : value + unit).toBe(written);
    },
  );
});
