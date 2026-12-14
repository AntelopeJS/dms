import type { DataControllerInstance } from "@antelopejs/interface-data-api";
import type { StoredRow } from "@antelopejs/interface-data-api/metadata";
import { getDataTypeId } from "@antelopejs/interface-dms/base/data-types";
import { MONEY_UNITS } from "@antelopejs/interface-dms/base/types/money";
import { getTableViewMetaFor } from "@antelopejs/interface-dms/base/table-view/internal/meta";
import { isNumber } from "@antelopejs/interface-dms/utils/internal/type-check";
import { z } from "zod";
import { getConfig } from "../../config";
import { minorUnitsAsDecimal } from "../../utils/money";

const PRICE_TYPE_ID = "price";
const DEFAULT_CURRENCY = "EUR";

const PriceOptionsSchema = z.object({
  unit: z.enum(MONEY_UNITS).optional(),
  currency: z.string().optional(),
});

/** The currency of each column that stores minor units, by the field it is exported under. */
export type MinorPriceColumns = ReadonlyMap<string, string>;

/**
 * The columns of a table view that store an amount in minor units, each with
 * the currency its amounts are written in: the column's own `currency`, else
 * the project's. A `currencyFrom` column is read in the project's currency
 * too, because the one code its rows hold takes a read of them that an export
 * does not make.
 */
export function minorPriceColumns(
  controller: DataControllerInstance,
): MinorPriceColumns {
  const projectCurrency = getConfig().currency ?? DEFAULT_CURRENCY;
  const columns = new Map<string, string>();
  for (const [field, { type }] of Object.entries(
    getTableViewMetaFor(controller).columns,
  )) {
    if (getDataTypeId(type) !== PRICE_TYPE_ID) continue;
    const { unit = "minor", currency } = PriceOptionsSchema.parse(
      type.options ?? {},
    );
    if (unit === "minor") columns.set(field, currency ?? projectCurrency);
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
