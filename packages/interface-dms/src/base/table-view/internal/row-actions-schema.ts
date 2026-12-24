import { z } from "zod";
import { type BlockOptionsFor, opaqueOption, ui } from "../../block-registry";
import type { CustomRowAction, RowActionRule } from "../../types/row-action";
import type { TableViewRowActionOptions } from "../options";

const rowActionConfigSchema = z.object({
  isEnabled: z
    .boolean()
    .optional()
    .describe("Turns the action off when `false`. On by default."),
  isVisible: z
    .boolean()
    .optional()
    .describe("Draws the action as an icon on the row, not in its ⋯ menu."),
  rule: ui(
    opaqueOption<RowActionRule>()
      .optional()
      .describe("Which rows offer the action: a rule on their fields."),
    { label: "Rule", widget: "json" },
  ),
});

interface RowActionDefaults {
  /**
   * Whether the table offers the action when nothing turns it off, to whoever
   * holds its permission. The factory reads an absent action as on, and says so
   * here so an editor's switch does not show a feature the table has as off.
   */
  offered?: boolean;
  /** When the action is offered at all, for one that depends on another. */
  note?: string;
}

const rowActionOption = (
  label: string,
  order: number,
  { offered = true, note }: RowActionDefaults = {},
) => {
  const action = z.union([z.boolean(), rowActionConfigSchema]);
  const described = note ? action.describe(note) : action;
  return ui(offered ? described.default(true) : described.optional(), {
    label,
    order,
    group: "features",
    widget: "switch",
  });
};

/** @internal The builder schema of a table view's `rowActions`. */
export const rowActionsSchema = z.object({
  add: rowActionOption("Adding data", 1, {
    note: "The button that opens the creation form. Needs the `new` route.",
  }),
  edit: rowActionOption("Editing data", 2, {
    note: "Opens the edit form of a row. Needs the `edit` route.",
  }),
  delete: rowActionOption("Deleting data", 3, {
    note: "Deletes a row after a confirmation. Needs the `delete` route.",
  }),
  details: rowActionOption("View details", 6, {
    offered: false,
    note: "Offered while editing is off: editing already opens the row.",
  }),
  duplicate: rowActionOption("Duplicate", 7, {
    note: "Opens the creation form filled in from the row. Needs the `add` permission.",
  }),
  archive: rowActionOption("Archive", 8, {
    note: "Moves a row to the archive. Offered while ghost delete (`archiveMode`) is on.",
  }),
  restore: rowActionOption("Restore", 9, {
    note: "Takes a row out of the archive. Offered while ghost delete (`archiveMode`) is on.",
  }),
  copyLink: rowActionOption("Copy link", 10, {
    note: "Copies a link that opens the row. Needs the `view` permission.",
  }),
  hasSelection: ui(
    z
      .boolean()
      .optional()
      .describe(
        "A checkbox on each row, to delete, archive, restore or export several at once. Off by default.",
      ),
    {
      label: "Row selection",
      order: 11,
      group: "features",
      widget: "switch",
    },
  ),
  custom: ui(
    opaqueOption<CustomRowAction[]>()
      .optional()
      .describe("Actions a module adds to the rows."),
    { label: "Custom actions", hidden: true },
  ),
  menuLabel: ui(
    z
      .string()
      .optional()
      .describe("Accessible name of a row's ⋯ menu, e.g. Actions for {name}."),
    { label: "Row menu label", order: 12, group: "features", advanced: true },
  ),
}) satisfies BlockOptionsFor<TableViewRowActionOptions>;
