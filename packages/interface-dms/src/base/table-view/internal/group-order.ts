import { z } from "zod";
import type { GroupedOptions } from "../options";

/**
 * The most values `grouped.order` lists: the list route reads one group at a
 * time.
 *
 * @internal
 */
export const MAX_GROUP_ORDER_VALUES = 50;

/**
 * The values a group order lists: 1 to {@link MAX_GROUP_ORDER_VALUES} scalars.
 *
 * @internal
 */
export const groupOrderSchema = z
  .array(z.union([z.string(), z.number(), z.boolean()]))
  .min(1)
  .max(MAX_GROUP_ORDER_VALUES);

/**
 * `grouped.order` orders the groups of one value each: `"items"` on a single
 * `SelectType` column, else values listed once each.
 *
 * @internal
 */
export function validateGroupOrder(
  controllerName: string,
  grouped: GroupedOptions,
  typeId: string | undefined,
  type: { options?: { multiple?: boolean } },
): void {
  const { order, groupByField, by } = grouped;
  if (order === undefined) return;
  const where = `TableView grouped order on ${controllerName}`;
  if (by && by !== "value") {
    throw new Error(
      `${where} orders groups of one value each, and "${groupByField}" is grouped by ${by}`,
    );
  }
  if (order === "items") {
    if (typeId !== "select" || type.options?.multiple) {
      throw new Error(
        `${where} follows the items of a SelectType, and "${groupByField}" is ${typeId ?? "untyped"}${type.options?.multiple ? " (multiple)" : ""}`,
      );
    }
    return;
  }
  if (order.length === 0 || order.length > MAX_GROUP_ORDER_VALUES) {
    throw new Error(
      `${where} lists ${order.length} values: give between 1 and ${MAX_GROUP_ORDER_VALUES}`,
    );
  }
  const seen = new Set(order.map((value) => JSON.stringify(value)));
  if (seen.size !== order.length) {
    throw new Error(`${where} lists a value twice`);
  }
}
