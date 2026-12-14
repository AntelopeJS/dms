import type { BlockSample } from "../../block-registry";

/** What the mockup's Components tab draws the table with: four orders, one column drawn as a status. */
export const TABLE_VIEW_SAMPLE = {
  options: {
    caption: "Latest orders",
    fetchUrl: "fixture:rows",
    rowIdKey: "_id",
    columns: {
      customer: { name: "Customer", type: "string", order: 1 },
      total: {
        name: "Total",
        type: "number",
        order: 2,
        display: { kind: "price", currency: "EUR" },
      },
      status: {
        name: "Status",
        type: "string",
        order: 3,
        display: {
          kind: "badge",
          items: [
            { value: "paid", label: "Paid", tone: "success" },
            { value: "pending", label: "Pending", tone: "warning" },
            { value: "refunded", label: "Refunded", tone: "neutral" },
          ],
        },
      },
      placedAt: { name: "Placed", type: "date", order: 4 },
    },
  },
  fixtures: {
    rows: [
      {
        _id: "o1",
        customer: "Atelier Brun",
        total: 124000,
        status: "paid",
        placedAt: "2026-01-05T09:12:00.000Z",
      },
      {
        _id: "o2",
        customer: "Maison Lefevre",
        total: 201500,
        status: "pending",
        placedAt: "2026-01-06T14:40:00.000Z",
      },
      {
        _id: "o3",
        customer: "Studio Nord",
        total: 48000,
        status: "paid",
        placedAt: "2026-01-07T11:05:00.000Z",
      },
      {
        _id: "o4",
        customer: "Cafe Rivage",
        total: 9600,
        status: "refunded",
        placedAt: "2026-01-08T16:30:00.000Z",
      },
    ],
  },
} satisfies BlockSample;
