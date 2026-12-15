import { PageController, RegisterPage } from "@antelopejs/interface-dms/page";
import { DefaultLayout } from "@antelopejs/interface-dms/base/layouts";
import { TableView } from "@antelopejs/interface-dms/base/table-view";
import { tableViewCategory } from "../category";
import { demoGuide } from "../guide";
import { inlineProductDataAPI, inlineProductInputsDataAPI } from "./data-api";

@RegisterPage()
export class PageTableViewInlineEdit extends PageController(
  "table-view-inline-edit",
  {
    displayName: "Inline edit",
    icon: "i-ph-pencil-simple-line",
    category: tableViewCategory,
    order: 106,
    description:
      "Edit the values of a product catalogue in the grid. Each change is saved when the cell is left. The first table shows the inputs on hover. The second draws them at rest.",
  },
  DefaultLayout({ fullWidth: true }),
) {
  static guide = demoGuide([
    {
      label: "Click a price or a name",
      text: "A click opens the cell as its input. Enter or a click elsewhere saves the value. Escape restores it. A value that did not change sends no request.",
    },
    {
      label: "Toggle Active",
      text: "A switch saves as it toggles and opens nothing. Stock is read-only on an inactive product, because the Stock column's disabledWhen depends on Active.",
    },
    {
      label: "Pick a category or a launch date",
      text: "A select or a date picker opens with the cell. The value is saved as soon as one is picked.",
    },
    {
      label: "Empty a name and press Enter",
      text: "The server refuses an empty name. The cell stays open on what you typed and is marked invalid, and a toast gives the reason.",
    },
    {
      label: "SKU and Notes",
      text: "SKU is read-only and Notes is a long text. Both keep their display. Edit Notes in the row's drawer, which a double-click outside an editable cell opens.",
    },
    {
      label: "Grouped display",
      text: "The same cells are edited under the group headers. Without the edit action the table is read-only.",
    },
    {
      label: "Second table: type into a cell",
      text: "Every editable cell is drawn as its input. Type a price and press ArrowDown. The price is saved and the focus moves to the price of the next row. Enter saves and keeps the focus in the cell. Escape restores the value. A click opens no row here. The row's Edit action opens it.",
    },
  ]);

  static products = TableView(inlineProductDataAPI, {
    caption: "Products",
    labelKey: "name",
    inlineEdit: true,
    formContainer: { type: "drawer" },
    defaultSort: { field: "name" },
    grouped: { groupByField: "category" },
    rowActions: {
      add: true,
      edit: true,
      delete: true,
      hasSelection: true,
    },
  });

  static productInputs = TableView(inlineProductInputsDataAPI, {
    caption: "Products, inputs at rest",
    labelKey: "name",
    inlineEdit: { inputs: "always" },
    rowClick: "none",
    formContainer: { type: "drawer" },
    defaultSort: { field: "name" },
    rowActions: {
      add: true,
      edit: true,
      delete: true,
    },
  });
}
