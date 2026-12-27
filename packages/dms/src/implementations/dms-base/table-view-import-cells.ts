import type { FieldValue } from "@antelopejs/interface-data-api/metadata";
import {
  type DataType,
  getDataTypeId,
} from "@antelopejs/interface-dms/base/data-types";
import { soleCurrency } from "@antelopejs/interface-dms/base/internal/column-references";
import { z } from "zod";
import { DecimalAmountError, decimalAsMinorUnits, ownValue } from "../../utils";

const REFUSAL_PREFIX = "$dms.refusals.table.";

/** What reading one cell answers: the value it holds, or why it is refused. */
export type DecodedCell =
  | { value: FieldValue }
  | { reason: string; params?: Record<string, string | number> };

/** The column an import file's cells are read for. */
export interface ImportColumn {
  field: string;
  /** The data type of the table view's column of that name, when it has one. */
  type: DataType | undefined;
  /** The currency a minor-unit price column falls back on; unset for any other column. */
  minorCurrency: string | undefined;
  /** The column a price column reads each row's currency from. */
  currencyColumn: string | undefined;
}

/** The cells of the row being read, by the header that names them. */
export type RowCells = ReadonlyMap<string, string>;

interface CellCodec {
  decode(text: string, column: ImportColumn, row: RowCells): DecodedCell;
  /** What an empty cell stands for; an empty cell leaves its field out when unset. */
  whenEmpty?: FieldValue;
}

const refusal = (
  name: string,
  params?: Record<string, string | number>,
): DecodedCell => ({
  reason: `${REFUSAL_PREFIX}${name}`,
  ...(params && { params }),
});

const INVALID_VALUE = "import_invalid_value";

const ListedValueOptions = z.object({
  multiple: z.boolean().optional(),
  range: z.boolean().optional(),
});

const listedValueOptions = (column: ImportColumn) =>
  ListedValueOptions.parse(column.type?.options ?? {});

function decodeJson(text: string): DecodedCell {
  try {
    const parsed = z.json().safeParse(JSON.parse(text));
    return parsed.success ? { value: parsed.data } : refusal(INVALID_VALUE);
  } catch {
    return refusal(INVALID_VALUE);
  }
}

const textCodec: CellCodec = { decode: (text) => ({ value: text }) };

const jsonCodec: CellCodec = { decode: decodeJson };

const numberCodec: CellCodec = {
  decode(text) {
    const value = Number(text);
    return text.trim() !== "" && Number.isFinite(value)
      ? { value }
      : refusal("import_not_a_number");
  },
};

const BOOLEAN_TEXTS: ReadonlyMap<string, boolean> = new Map([
  ["1", true],
  ["true", true],
  ["0", false],
  ["false", false],
]);

const booleanCodec: CellCodec = {
  decode(text) {
    const value = BOOLEAN_TEXTS.get(text.trim().toLowerCase());
    return value === undefined ? refusal(INVALID_VALUE) : { value };
  },
  whenEmpty: false,
};

/** A date is read as the text the export writes; a range or a list of dates is JSON. */
const dateCodec: CellCodec = {
  decode(text, column, row) {
    const { multiple, range } = listedValueOptions(column);
    return (multiple || range ? jsonCodec : textCodec).decode(
      text,
      column,
      row,
    );
  },
};

/** A choice is its text, or a JSON list when the column takes several. */
const choiceCodec: CellCodec = {
  decode(text, column, row) {
    return (listedValueOptions(column).multiple ? jsonCodec : textCodec).decode(
      text,
      column,
      row,
    );
  },
};

function rowCurrency(column: ImportColumn, row: RowCells): string | undefined {
  const cell =
    column.currencyColumn === undefined
      ? undefined
      : row.get(column.currencyColumn);
  return cell === undefined
    ? undefined
    : soleCurrency([cell.trim().toUpperCase()]);
}

function refusedAmount(error: DecimalAmountError, currency: string) {
  switch (error.fault) {
    case "not_a_decimal":
      return refusal("import_not_a_number");
    case "too_many_decimals":
      return refusal("import_too_many_decimals", {
        currency,
        decimals: error.decimals,
      });
    case "out_of_range":
      return refusal(INVALID_VALUE);
  }
}

/**
 * A price in minor units is written as a decimal in the main unit of its
 * currency (the row's own, else the column's), so `12.34` stores 1234; a price
 * in major units is the number as written.
 */
const priceCodec: CellCodec = {
  decode(text, column, row) {
    if (column.minorCurrency === undefined) {
      return numberCodec.decode(text, column, row);
    }
    const currency = rowCurrency(column, row) ?? column.minorCurrency;
    try {
      return { value: decimalAsMinorUnits(text, currency) };
    } catch (error) {
      if (error instanceof DecimalAmountError) {
        return refusedAmount(error, currency);
      }
      throw error;
    }
  },
};

/**
 * How each data type's cells are read back from what the export writes: the
 * types that hold more than their text. A type missing here is read as its
 * text, and its validator judges it.
 */
const CODECS = {
  number: numberCodec,
  percentage: numberCodec,
  price: priceCodec,
  boolean: booleanCodec,
  date: dateCodec,
  select: choiceCodec,
  relation: choiceCodec,
  cascader_relation: choiceCodec,
  address: jsonCodec,
  tags: jsonCodec,
  array: jsonCodec,
  key_value: jsonCodec,
  file: jsonCodec,
  image: jsonCodec,
} satisfies Record<string, CellCodec>;

/**
 * What a cell holds for `column`, or `undefined` when the cell leaves its
 * field out (an empty cell, except where the type reads it as a value).
 */
export function decodeCell(
  column: ImportColumn,
  text: string,
  row: RowCells,
): DecodedCell | undefined {
  const typeId = column.type && getDataTypeId(column.type);
  const codec =
    (typeId === undefined ? undefined : ownValue(CODECS, typeId)) ?? textCodec;
  if (text !== "") return codec.decode(text, column, row);
  return codec.whenEmpty === undefined ? undefined : { value: codec.whenEmpty };
}
