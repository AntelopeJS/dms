import { PageController, RegisterPage } from "@antelopejs/interface-dms/page";
import { Matrix } from "@antelopejs/interface-dms/base/matrix";
import type { MatrixColumn } from "@antelopejs/interface-dms/base/matrix";
import { DefaultDataTypes } from "@antelopejs/interface-dms/base/data-types/default-types";
import { DefaultLayout } from "@antelopejs/interface-dms/base/layouts";
import { matrixCategory } from "../category";
import { SIZES, STOCK_API, sizeColumn } from "./data";

const UNDO_SECONDS = 10;

const sizeColumns = Object.fromEntries(
  SIZES.map((size, index): [string, MatrixColumn] => [
    sizeColumn(size),
    {
      name: String(size),
      type: new DefaultDataTypes.NumberType({ min: 0, step: 1 }),
      order: index + 1,
    },
  ]),
);

@RegisterPage()
export class PageMatrixStock extends PageController(
  "matrix-stock",
  {
    displayName: "Stock by size",
    icon: "i-ph-sneaker",
    category: matrixCategory,
    order: 2,
    description:
      "Change a few counts, check them in the review list, then save them all at once. A greyed cell is a size the store does not carry, a count under 3 is tinted, and a negative count is refused.",
  },
  DefaultLayout({ fullWidth: true }),
) {
  static grid = Matrix({
    fetchUrl: STOCK_API,
    saveUrl: `${STOCK_API}/save`,
    rowIdKey: "id",
    labelKey: "store",
    saveMode: "staged",
    review: true,
    undoSeconds: UNDO_SECONDS,
    columns: {
      store: {
        name: "Store",
        type: new DefaultDataTypes.StringType(),
        editable: false,
        order: 0,
      },
      ...sizeColumns,
    },
  });
}
