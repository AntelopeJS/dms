import { z } from "zod";
import { MATRIX_API } from "../category";
import {
  cellColumn,
  type OptionStyle,
  readOnlyColumn,
  rowsStore,
} from "../columns";

export const ORDERS_API = `${MATRIX_API}/orders`;
/** Published once orders were saved: the grid reads its rows again. */
export const ORDERS_TOPIC = "playground:matrix-orders";

const StatusSchema = z.enum(
  ["pending", "paid", "shipped", "cancelled"],
  "This status does not exist.",
);

const STATUS_STYLE = {
  pending: { label: "Pending", textColor: "warning" },
  paid: { label: "Paid", textColor: "success" },
  shipped: { label: "Shipped", textColor: "info" },
  cancelled: { label: "Cancelled", textColor: "error" },
} satisfies Record<z.infer<typeof StatusSchema>, OptionStyle>;

export const ORDER_STATUSES = StatusSchema.options.map((value) => ({
  value,
  ...STATUS_STYLE[value],
}));

/** What each editable field of an order takes, and what the route says when it does not. */
export const ORDER_FIELDS = {
  customer: z.string().trim().min(1, "A customer name is required."),
  status: StatusSchema,
  amount: z.number("An amount is a number.").min(0, "An amount is 0 or more."),
  quantity: z
    .number("A quantity is a whole number.")
    .int("A quantity is a whole number.")
    .min(1, "A quantity under 1 is refused. Cancel the order instead."),
  dueDate: z
    .string()
    .refine(
      (value) => !Number.isNaN(Date.parse(value)),
      "A due date is a date.",
    ),
};

/** An order as the grid lists it. */
export interface Order extends z.infer<z.ZodObject<typeof ORDER_FIELDS>> {
  id: string;
  reference: string;
}

const CUSTOMERS = [
  "Acme",
  "Globex",
  "Initech",
  "Umbrella",
  "Hooli",
  "Stark",
  "Wayne",
  "Wonka",
];
const ORDER_COUNT = 60;
const FIRST_REFERENCE = 1000;
const FIRST_DUE_DAY = Date.UTC(2026, 0, 5);
const DAY_MS = 86_400_000;
const DUE_SPREAD_DAYS = 45;
const CUSTOMER_STEP = 5;
const STATUS_STEP = 7;
const AMOUNT_STEP = 37;
const AMOUNT_RANGE = 480;
const AMOUNT_BASE = 20;
const QUANTITY_STEP = 3;
const QUANTITY_RANGE = 9;
const DUE_STEP = 11;

function seedOrder(n: number): Order {
  return {
    id: `ord-${n + 1}`,
    reference: `ORD-${FIRST_REFERENCE + n}`,
    customer: CUSTOMERS[(n * CUSTOMER_STEP) % CUSTOMERS.length],
    status: ORDER_STATUSES[(n * STATUS_STEP) % ORDER_STATUSES.length].value,
    amount: AMOUNT_BASE + ((n * AMOUNT_STEP) % AMOUNT_RANGE),
    quantity: 1 + ((n * QUANTITY_STEP) % QUANTITY_RANGE),
    dueDate: new Date(
      FIRST_DUE_DAY + ((n * DUE_STEP) % DUE_SPREAD_DAYS) * DAY_MS,
    ).toISOString(),
  };
}

/** The orders, in memory: a reload shows what was saved, a restart puts the seed back. */
export const orders: Order[] = Array.from({ length: ORDER_COUNT }, (_, n) =>
  seedOrder(n),
);

/** The order of that id, `undefined` when there is none. */
export function orderById(id: string): Order | undefined {
  return orders.find((order) => order.id === id);
}

const COLUMNS = {
  reference: readOnlyColumn((order: Order) => order.reference),
  customer: cellColumn(ORDER_FIELDS.customer, {
    get: (order: Order) => order.customer,
    set: (order, value) => {
      order.customer = value;
    },
  }),
  status: cellColumn(ORDER_FIELDS.status, {
    get: (order: Order) => order.status,
    set: (order, value) => {
      order.status = value;
    },
  }),
  amount: cellColumn(ORDER_FIELDS.amount, {
    get: (order: Order) => order.amount,
    set: (order, value) => {
      order.amount = value;
    },
  }),
  quantity: cellColumn(ORDER_FIELDS.quantity, {
    get: (order: Order) => order.quantity,
    set: (order, value) => {
      order.quantity = value;
    },
  }),
  dueDate: cellColumn(ORDER_FIELDS.dueDate, {
    get: (order: Order) => order.dueDate,
    set: (order, value) => {
      order.dueDate = value;
    },
  }),
};

/** The cells of the orders, as the save route reads, checks and writes them. */
export const ordersStore = rowsStore(orders, COLUMNS);
