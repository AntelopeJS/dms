import type { DataControllerInstance } from "@antelopejs/interface-data-api";
import type { StoredRow } from "@antelopejs/interface-data-api/metadata";
import { getDataTypeId } from "@antelopejs/interface-dms/base/data-types";
import { MONEY_UNITS } from "@antelopejs/interface-dms/base/types/money";
import { getTableViewMetaFor } from "@antelopejs/interface-dms/base/table-view/internal/meta";
import { soleCurrency } from "@antelopejs/interface-dms/base/internal/column-references";
import {
  isNumber,
  isString,
} from "@antelopejs/interface-dms/utils/internal/type-check";
import { z } from "zod";
import { getConfig } from "../../config";
import { minorUnitsAsDecimal } from "../../utils/money";

const PRICE_TYPE_ID = "price";
const DEFAULT_CURRENCY = "EUR";

const PriceOptionsSchema = z.object({
  unit: z.enum(MONEY_UNITS).optional(),
  currency: z.string().optional(),
  currencyFrom: z.object({ column: z.string() }).optional(),
});

/** The currency of each column that stores minor units, by the field it is exported under. */
export type MinorPriceColumns = ReadonlyMap<string, string>;

/** The most distinct entries one read of an export's column takes. */
const MAX_DISTINCT_ENTRIES = 1_000;

const DistinctEntries = z.array(z.unknown());

/** The rows an export reads, as far as a read of one column's distinct values needs. */
interface DistinctReadable {
  distinct(column: string): {
    slice(start: number, end: number): { run(): Promise<unknown[]> };
  };
}

/**
 * The text values `column` holds over the rows `query` reads; none when it
 * holds more entries than one read takes.
 */
async function readDistinctTexts(
  query: DistinctReadable,
  column: string,
): Promise<string[] | undefined> {
  const held = DistinctEntries.parse(
    await query
      .distinct(column)
      .slice(0, MAX_DISTINCT_ENTRIES + 1)
      .run(),
  );
  if (held.length > MAX_DISTINCT_ENTRIES) return undefined;
  return [...new Set(held.filter(isString))];
}

/**
 * The columns of a table view that store an amount in minor units, each with
 * the currency its amounts are written in: the column's own `currency` when it
 * is a known ISO 4217 code, else
 * the one ISO 4217 code the column `currencyFrom` names holds over the rows
 * `query` reads (one read of its distinct values), else the project's.
 */
export async function minorPriceColumns(
  controller: DataControllerInstance,
  query: DistinctReadable,
): Promise<MinorPriceColumns> {
  const projectCurrency = getConfig().currency ?? DEFAULT_CURRENCY;
  const columns = new Map<string, string>();
  const referenced = new Map<string, Promise<string | undefined>>();
  const currencyHeldBy = (column: string): Promise<string | undefined> => {
    const held =
      referenced.get(column) ??
      readDistinctTexts(query, column).then((values) => soleCurrency(values));
    referenced.set(column, held);
    return held;
  };
  for (const [field, { type }] of Object.entries(
    getTableViewMetaFor(controller).columns,
  )) {
    if (getDataTypeId(type) !== PRICE_TYPE_ID) continue;
    const {
      unit = "minor",
      currency,
      currencyFrom,
    } = PriceOptionsSchema.parse(type.options ?? {});
    if (unit !== "minor") continue;
    const read =
      soleCurrency(currency === undefined ? undefined : [currency]) ??
      (currencyFrom && (await currencyHeldBy(currencyFrom.column)));
    columns.set(field, read ?? projectCurrency);
  }
  return columns;
}

/**
 * The row with each minor-unit amount written as a plain decimal in the main
 * unit of its currency, so a spreadsheet reads the amount ("12.34" for EUR
 * 1234). A value that is no whole number of minor units, and every other
 * column, stays as stored.
 */
export function withMinorPricesAsDecimals(
  row: StoredRow,
  columns: MinorPriceColumns,
): StoredRow {
  if (columns.size === 0) return row;
  const written: StoredRow = { ...row };
  for (const [field, currency] of columns) {
    const stored = written[field];
    if (isNumber(stored) && Number.isSafeInteger(stored)) {
      written[field] = minorUnitsAsDecimal(stored, currency);
    }
  }
  return written;
}
