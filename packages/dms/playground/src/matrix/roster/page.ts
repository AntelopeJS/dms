import { PageController, RegisterPage } from "@antelopejs/interface-dms/page";
import { Matrix } from "@antelopejs/interface-dms/base/matrix";
import type { MatrixColumn } from "@antelopejs/interface-dms/base/matrix";
import { DefaultDataTypes } from "@antelopejs/interface-dms/base/data-types/default-types";
import { DefaultLayout } from "@antelopejs/interface-dms/base/layouts";
import { matrixCategory } from "../category";
import { DAYS, ROSTER_API, SHIFTS } from "./data";

const dayColumns = Object.fromEntries(
  DAYS.map((day, index): [string, MatrixColumn] => [
    day.id,
    {
      name: day.name,
      type: new DefaultDataTypes.SelectType({ items: SHIFTS }),
      order: index + 1,
    },
  ]),
);

@RegisterPage()
export class PageMatrixRoster extends PageController(
  "matrix-roster",
  {
    displayName: "Weekly roster",
    icon: "i-ph-calendar-dots",
    category: matrixCategory,
    order: 3,
    description:
      "Pick a shift for a person on a day. Each pick is saved at once, and the last save wins.",
  },
  DefaultLayout({ fullWidth: true }),
) {
  static grid = Matrix({
    fetchUrl: ROSTER_API,
    saveUrl: `${ROSTER_API}/save`,
    rowIdKey: "id",
    labelKey: "person",
    columns: {
      person: {
        name: "Person",
        type: new DefaultDataTypes.StringType(),
        editable: false,
        order: 0,
      },
      ...dayColumns,
    },
  });
}
