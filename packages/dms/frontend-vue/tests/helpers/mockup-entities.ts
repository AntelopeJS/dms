import type { MockupEntityState } from "../../layers/dms-ui/app/entries/utils/mockup";

/** The contract's `customers`: no declared `id`, so the state carries the implied string one. */
export const CUSTOMERS: MockupEntityState = {
  name: "customers",
  fields: [
    { name: "id", type: "string" },
    { name: "name", type: "string" },
    { name: "email", type: "email" },
  ],
  rows: [
    { id: "c1", name: "Durand SA", email: "contact@durand.example" },
    { id: "c2", name: "Martin & Co", email: "hello@martin.example" },
  ],
  pages: ["customers"],
};

/** The contract's `orders`: a numeric `id`, a ref, a price, an enum and a date, tenant-scoped, used by two pages. */
export const ORDERS: MockupEntityState = {
  name: "orders",
  tenantScoped: true,
  fields: [
    { name: "id", type: "number" },
    { name: "customerId", type: "ref", to: "customers" },
    { name: "total", type: "price" },
    {
      name: "status",
      type: "enum",
      values: ["pending", "in_transit", "delivered"],
    },
    { name: "placedAt", type: "date" },
  ],
  rows: [
    {
      id: 1042,
      customerId: "c1",
      total: 1240,
      status: "delivered",
      placedAt: "2026-11-02",
    },
    {
      id: 1047,
      customerId: "c2",
      total: 860,
      status: "in_transit",
      placedAt: "2026-11-05",
    },
    {
      id: 2003,
      customerId: "c1",
      total: 410,
      status: "pending",
      placedAt: "2026-11-09",
    },
  ],
  pages: ["orders", "dashboard"],
};
