import type { RequestContext } from "@antelopejs/interface-api";
import type { DataControllerInstance } from "@antelopejs/interface-data-api";
import type { StoredRow } from "@antelopejs/interface-data-api/metadata";
import type { User } from "@antelopejs/interface-dms/auth/db";
import {
  type DataType,
  getDataTypeId,
} from "@antelopejs/interface-dms/base/data-types";
import { MONEY_UNITS } from "@antelopejs/interface-dms/base/types/money";
import { getTableViewMetaFor } from "@antelopejs/interface-dms/base/table-view/internal/meta";
import { soleCurrency } from "@antelopejs/interface-dms/base/internal/column-references";
import { isNumber } from "@antelopejs/interface-dms/utils/internal/type-check";
import { z } from "zod";
import { getConfig } from "../../config";
import { minorUnitsAsDecimal } from "../../utils";
import { distinctWithSearch } from "./distinct-values";

const PRICE_TYPE_ID = "price";
const DEFAULT_CURRENCY = "EUR";

const PriceOptionsSchema = z.object({
  unit: z.enum(MONEY_UNITS).optional(),
  currency: z.string().optional(),
  currencyFrom: z.object({ column: z.string() }).optional(),
});

/** The currency of each column that stores minor units, by the field it is exported under. */
export type MinorPriceColumns = ReadonlyMap<string, string>;

/**
 * The column a price column reads each row's currency from: the one its
 * `currencyFrom` names, unless its own `currency` is a known ISO 4217 code.
 */
export function priceCurrencyColumn(type: DataType): string | undefined {
  const { currency, currencyFrom } = PriceOptionsSchema.parse(
    type.options ?? {},
  );
  const own = soleCurrency(
    currency === undefined ? undefined : [currency.toUpperCase()],
  );
  return own === undefined ? currencyFrom?.column : undefined;
}

function withoutQuery(ctx: RequestContext): RequestContext {
  const url = new URL(ctx.url);
  url.search = "";
  return { ...ctx, url };
}

async function currencyHeldBy(
  controller: DataControllerInstance,
  ctx: RequestContext,
  column: string,
  user: User | undefined,
): Promise<string | undefined> {
  const [entry] = await distinctWithSearch(
    controller,
    withoutQuery(ctx),
    [column],
    user,
  );
  return entry?.complete ? soleCurrency(entry.values) : undefined;
}

/**
 * The columns of a table view that store an amount in minor units, each with
 * the currency its amounts are written in, as the dashboard writes them: the
 * column's own `currency` when it is a known ISO 4217 code, else the one code
 * the column `currencyFrom` names holds over every row the caller may list,
 * else the project's.
 */
export async function minorPriceColumns(
  controller: DataControllerInstance,
  ctx: RequestContext,
  user: User | undefined,
): Promise<MinorPriceColumns> {
  const projectCurrency = getConfig().currency ?? DEFAULT_CURRENCY;
  const columns = new Map<string, string>();
  const referenced = new Map<string, Promise<string | undefined>>();
  const heldBy = (column: string): Promise<string | undefined> => {
    const held =
      referenced.get(column) ?? currencyHeldBy(controller, ctx, column, user);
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
      soleCurrency(
        currency === undefined ? undefined : [currency.toUpperCase()],
      ) ??
      (currencyFrom && (await heldBy(currencyFrom.column)));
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
