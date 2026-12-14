import type { ControllerClass } from "@antelopejs/interface-api";
import { Logging } from "@antelopejs/interface-core/logging";
import { getDataTypeId } from "../../data-types/core";
import type { TableViewMeta } from "../meta";

const PRICE_TYPE_ID = "price";
const controllersWarnedForPriceUnits = new WeakSet<ControllerClass>();

/**
 * Warn, once per controller, naming every price column that leaves `unit`
 * out: its values are read as whole minor units, which is wrong for a column
 * that stores decimal amounts.
 *
 * @internal
 */
export function warnIfPriceColumnsLackUnit(
  controller: ControllerClass,
  location: string,
  meta: TableViewMeta,
): void {
  if (controllersWarnedForPriceUnits.has(controller)) return;
  const undeclared = Object.entries(meta.columns)
    .filter(
      ([, column]) =>
        getDataTypeId(column.type) === PRICE_TYPE_ID &&
        column.type.options?.unit === undefined,
    )
    .map(([key]) => `"${key}"`);
  if (undeclared.length === 0) return;
  controllersWarnedForPriceUnits.add(controller);
  const [only] = undeclared;
  const subject =
    undeclared.length === 1
      ? `price column ${only} states no unit, so its values are`
      : `price columns ${undeclared.join(", ")} state no unit, so their values are`;
  Logging.Warn(
    `[DMS] TableView on "${controller.name}" (${location}): ${subject} read as whole minor units (cents). Add unit: "major" to a column that stores decimal amounts, or unit: "minor" to confirm.`,
  );
}
