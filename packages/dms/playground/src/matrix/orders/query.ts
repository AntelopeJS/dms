import type {
  MatrixListFilter,
  MatrixListQuery,
} from "@antelopejs/interface-dms/base/matrix";
import { ownEntry } from "../../own-entry";
import { type Order, orders } from "./data";

const DEFAULT_PAGE_SIZE = 20;

/** The columns the list filters on. */
const FILTERED = { status: (order: Order) => order.status };

/** The filter modes the grid sends for them. Every order has a status. */
const MODES = {
  is: (value: string, expected: string) => value === expected,
  is_not: (value: string, expected: string) => value !== expected,
  is_empty: () => false,
  is_not_empty: () => true,
};

/** The columns the list sorts on. */
const SORTS = {
  reference: (a: Order, b: Order) => a.reference.localeCompare(b.reference),
  customer: (a: Order, b: Order) => a.customer.localeCompare(b.customer),
  status: (a: Order, b: Order) => a.status.localeCompare(b.status),
  amount: (a: Order, b: Order) => a.amount - b.amount,
  quantity: (a: Order, b: Order) => a.quantity - b.quantity,
  dueDate: (a: Order, b: Order) => a.dueDate.localeCompare(b.dueDate),
};

function passes(order: Order, { column, mode, value }: MatrixListFilter) {
  const compare = ownEntry(MODES, mode);
  const read = ownEntry(FILTERED, column);
  return !compare || !read || compare(read(order), value);
}

function matchesSearch(order: Order, search: string | undefined): boolean {
  if (!search) return true;
  return `${order.reference} ${order.customer}`
    .toLowerCase()
    .includes(search.toLowerCase());
}

function sorted(rows: Order[], sort: MatrixListQuery["sort"]): Order[] {
  const compare = sort && ownEntry(SORTS, sort.field);
  if (!compare) return rows;
  const direction = sort.desc ? -1 : 1;
  return [...rows].sort((a, b) => compare(a, b) * direction);
}

/**
 * The orders a list query asks for: its search, its `filter_<column>` filters,
 * its sort, then the page its `offset` and `limit` name.
 */
export function listOrders({ search, sort, filters, page }: MatrixListQuery) {
  const rows = sorted(
    orders.filter(
      (order) =>
        matchesSearch(order, search) &&
        filters.every((filter) => passes(order, filter)),
    ),
    sort,
  );
  const offset = page?.offset ?? 0;
  const limit = page?.limit ?? DEFAULT_PAGE_SIZE;
  return { results: rows.slice(offset, offset + limit), total: rows.length };
}
