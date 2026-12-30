import type { MockupSpecDocument } from "../../layers/dms-ui/app/entries/utils/mockupSpec";
import { mockupPage, mockupState } from "./mockup-runtime";

/** Two-KPI Orders page spec shared by edit-mode and placing tests. */
export function orderDeskSpec(): MockupSpecDocument {
  return {
    version: 1,
    pages: [
      {
        id: "orders",
        title: "Orders",
        tree: [
          { id: "revenue", type: "KpiCard", options: { title: "Revenue" } },
          { id: "orders", type: "KpiCard", options: { title: "Orders" } },
        ],
      },
    ],
  };
}

export const ORDER_DESK_STATE = mockupState({
  pages: [
    mockupPage({
      options: {},
      tree: [],
      paths: { "block-0": "/pages/0/tree/0", "block-1": "/pages/0/tree/1" },
    }),
  ],
});

export const ORDER_DESK_RECTS = [
  { path: "block-0", rect: { x: 0, y: 40, width: 400, height: 100 } },
  { path: "block-1", rect: { x: 0, y: 160, width: 400, height: 100 } },
];
