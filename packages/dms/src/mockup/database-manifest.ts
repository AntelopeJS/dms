import { STATUS_BADGES, table } from "./manifest-blocks";
import type { MockupSpecPage } from "./model";
import type { ModuleManifest } from "./module-manifests";

const DATABASE_DIAGRAM: MockupSpecPage = {
  id: "database-diagram",
  title: "Diagram",
  icon: "i-ph-graph",
  tree: [
    {
      type: "sketch",
      options: {
        caption:
          "Schema diagram: the database module's SchemaDiagramBoard draws it from the connected database",
        height: 360,
        html: '<div class="board"><div class="entity"><b>customers</b><span>_id</span><span>company</span><span>plan</span></div><div class="link"></div><div class="entity"><b>orders</b><span>_id</span><span>customer_id</span><span>total</span><span>status</span></div><div class="link"></div><div class="entity"><b>invoices</b><span>_id</span><span>order_id</span><span>amount</span></div></div>',
        css: ".board{display:flex;align-items:center;gap:0;padding:32px;justify-content:center}.entity{display:flex;flex-direction:column;gap:6px;min-width:150px;padding:12px;border:1px solid var(--sketch-border);border-radius:var(--sketch-radius);background:var(--sketch-surface-muted);color:var(--sketch-text-muted)}.entity b{color:var(--sketch-text-strong);padding-bottom:6px;border-bottom:1px solid var(--sketch-border)}.link{width:48px;height:2px;background:var(--sketch-border)}",
      },
    },
  ],
};

const DATABASE_DATA: MockupSpecPage = {
  id: "database-data",
  title: "Data",
  icon: "i-ph-table",
  fixtures: {
    orders: [
      {
        _id: "ord-1",
        customer: "Acme Logistics",
        total: 1240,
        status: "Paid",
        placedAt: "2026-03-04T09:00:00.000Z",
      },
      {
        _id: "ord-2",
        customer: "Northwind Foods",
        total: 480,
        status: "Open",
        placedAt: "2026-03-11T14:30:00.000Z",
      },
      {
        _id: "ord-3",
        customer: "Globex Energy",
        total: 2950,
        status: "Paid",
        placedAt: "2026-03-19T08:15:00.000Z",
      },
      {
        _id: "ord-4",
        customer: "Initech",
        total: 310,
        status: "Failed",
        placedAt: "2026-03-26T16:45:00.000Z",
      },
    ],
  },
  tree: [
    table("Orders", "orders", {
      customer: { name: "Customer", type: "string" },
      total: {
        name: "Total",
        type: "number",
        display: { kind: "price", currency: "EUR" },
      },
      status: { name: "Status", type: "string", display: STATUS_BADGES },
      placedAt: { name: "Placed", type: "date" },
    }),
  ],
};

/** The Database module's manifest. */
export const DATABASE_MANIFEST: ModuleManifest = {
  title: "Database",
  categories: [],
  pages: [DATABASE_DIAGRAM, DATABASE_DATA],
};
