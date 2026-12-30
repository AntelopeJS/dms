import { feature, PAGES } from "./table-view-data";
import type { PlaygroundFeature } from "./types";

/** The TableView inline edit's features, shown on its demo page. */
export const INLINE_EDIT: PlaygroundFeature[] = [
  feature(
    "Cells edited in the grid, each saved when it is left",
    "TableView({ inlineEdit: true })",
    PAGES.inlineEdit,
  ),
  feature(
    "Editable cells drawn as their inputs",
    'TableView({ inlineEdit: { inputs: "always" } })',
    PAGES.inlineEdit,
  ),
  feature(
    "Rows opened from their actions only, not by a click",
    'TableView({ rowClick: "none" })',
    PAGES.inlineEdit,
  ),
];
