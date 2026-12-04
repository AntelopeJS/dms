import { getDataTypeId } from "../../data-types";
import type { TableViewMeta } from "../meta";
import {
  listedSelectItems,
  untonedBadgeText,
  untonedBadgeValues,
} from "./badge-tones";
import { serializeColumnDisplay } from "./column-display";

/**
 * A column the table draws as a status badge gives each of its values a tone:
 * the DMS refuses one it would draw in no colour, when the page registers.
 *
 * @internal
 */
export function validateBadgeTones(
  controllerName: string,
  meta: Pick<TableViewMeta, "columns">,
): void {
  for (const [key, column] of Object.entries(meta.columns)) {
    const untoned = untonedBadgeValues({
      items:
        getDataTypeId(column.type) === "select"
          ? listedSelectItems(column.type.options)
          : undefined,
      display: serializeColumnDisplay(column.display),
    });
    if (untoned.length === 0) continue;
    throw new Error(
      `TableView column "${key}" on ${controllerName} ${untonedBadgeText(untoned)}`,
    );
  }
}
