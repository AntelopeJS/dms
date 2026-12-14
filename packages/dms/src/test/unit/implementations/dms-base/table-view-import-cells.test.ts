import { DefaultDataTypes } from "@antelopejs/interface-dms/base/data-types/default-types";
import { expect } from "chai";
import {
  decodeCell,
  type ImportColumn,
} from "../../../../implementations/dms-base/table-view-import-cells";

const NO_ROW = new Map<string, string>();

function column(
  type: ImportColumn["type"],
  rest: Partial<ImportColumn> = {},
): ImportColumn {
  return {
    field: "field",
    type,
    minorCurrency: undefined,
    currencyColumn: undefined,
    ...rest,
  };
}

const REFUSAL = "$dms.refusals.table.";

describe("table view import: each cell is read back as the export wrote it", () => {
  it("leaves a field out for an empty cell, but reads an empty boolean as false: the export writes false as nothing", () => {
    expect(
      decodeCell(column(new DefaultDataTypes.StringType()), "", NO_ROW),
    ).to.equal(undefined);
    expect(
      decodeCell(column(new DefaultDataTypes.NumberType()), "", NO_ROW),
    ).to.equal(undefined);
    expect(
      decodeCell(column(new DefaultDataTypes.BooleanType()), "", NO_ROW),
    ).to.deep.equal({ value: false });
  });

  it("reads a boolean the export wrote as 1, and refuses a word it never writes", () => {
    const boolean = column(new DefaultDataTypes.BooleanType());
    expect(decodeCell(boolean, "1", NO_ROW)).to.deep.equal({ value: true });
    expect(decodeCell(boolean, "true", NO_ROW)).to.deep.equal({ value: true });
    expect(decodeCell(boolean, "false", NO_ROW)).to.deep.equal({
      value: false,
    });
    expect(decodeCell(boolean, "maybe", NO_ROW)).to.deep.equal({
      reason: `${REFUSAL}import_invalid_value`,
    });
  });

  it("reads a number as a number and refuses text, NaN and Infinity", () => {
    const number = column(new DefaultDataTypes.NumberType());
    expect(decodeCell(number, "3.5", NO_ROW)).to.deep.equal({ value: 3.5 });
    for (const text of ["abc", "NaN", "Infinity", " "]) {
      expect(decodeCell(number, text, NO_ROW), text).to.deep.equal({
        reason: `${REFUSAL}import_not_a_number`,
      });
    }
  });

  it("reads a list, a range and an object as the JSON the export wrote, and a single date or choice as its text", () => {
    const labels = column(
      new DefaultDataTypes.SelectType({ items: [], multiple: true }),
    );
    expect(decodeCell(labels, '["a","b"]', NO_ROW)).to.deep.equal({
      value: ["a", "b"],
    });
    const range = column(new DefaultDataTypes.DateType({ range: true }));
    expect(
      decodeCell(range, '{"start":"2026-01-01","end":"2026-01-31"}', NO_ROW),
    ).to.deep.equal({ value: { start: "2026-01-01", end: "2026-01-31" } });
    expect(
      decodeCell(
        column(new DefaultDataTypes.DateType()),
        "2026-03-04T10:15:30.000Z",
        NO_ROW,
      ),
    ).to.deep.equal({ value: "2026-03-04T10:15:30.000Z" });
    expect(
      decodeCell(
        column(new DefaultDataTypes.SelectType({ items: [] })),
        "open",
        NO_ROW,
      ),
    ).to.deep.equal({ value: "open" });
    expect(decodeCell(labels, "[not json", NO_ROW)).to.deep.equal({
      reason: `${REFUSAL}import_invalid_value`,
    });
  });

  it("reads a minor price in the currency of the row's own cell when it is a known code, else the column's", () => {
    const fee = column(
      new DefaultDataTypes.PriceType({ currencyFrom: { column: "currency" } }),
      { minorCurrency: "EUR", currencyColumn: "currency" },
    );
    const row = (currency: string) => new Map([["currency", currency]]);
    expect(decodeCell(fee, "12.50", row("EUR"))).to.deep.equal({ value: 1250 });
    expect(decodeCell(fee, "1500", row("JPY"))).to.deep.equal({ value: 1500 });
    expect(decodeCell(fee, "12.50", row("not-a-code"))).to.deep.equal({
      value: 1250,
    });
    expect(decodeCell(fee, "12.50", NO_ROW)).to.deep.equal({ value: 1250 });
    expect(decodeCell(fee, "12.5", row("JPY"))).to.deep.equal({
      reason: `${REFUSAL}import_too_many_decimals`,
      params: { currency: "JPY", decimals: 0 },
    });
  });

  it("reads a major price as the number written, and a minor price never as that number", () => {
    const major = column(
      new DefaultDataTypes.PriceType({ unit: "major", currency: "EUR" }),
    );
    expect(decodeCell(major, "12.345", NO_ROW)).to.deep.equal({
      value: 12.345,
    });
    const minor = column(new DefaultDataTypes.PriceType({ currency: "EUR" }), {
      minorCurrency: "EUR",
    });
    expect(decodeCell(minor, "12.34", NO_ROW)).to.deep.equal({ value: 1234 });
  });
});
