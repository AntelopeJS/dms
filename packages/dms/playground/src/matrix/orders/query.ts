import { ownEntry } from "../../own-entry";
import { type Order, orders } from "./data";

const DEFAULT_PAGE_SIZE = 20;
const FILTER_PREFIX = "filter_";

/** The columns the list filters on. */
const FILTERED = { status: (order: Order) => order.status };

/** The filter modes the grid sends for them. */
const MODES = {
  is: (value: string, expected: string) => value === expected,
  is_not: (value: string, expected: string) => value !== expected,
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

function matchesFilters(order: Order, query: URLSearchParams): boolean {
  return [...query.entries()].every(([name, raw]) => {
    if (!name.startsWith(FILTER_PREFIX)) return true;
    const separator = raw.indexOf(":");
    const mode = ownEntry(MODES, raw.slice(0, separator));
    const read = ownEntry(FILTERED, name.slice(FILTER_PREFIX.length));
    return !mode || !read || mode(read(order), raw.slice(separator + 1));
  });
}

function matchesSearch(order: Order, query: URLSearchParams): boolean {
  const search = query.get("search")?.trim().toLowerCase();
  if (!search) return true;
  return `${order.reference} ${order.customer}`.toLowerCase().includes(search);
}

function sorted(rows: Order[], query: URLSearchParams): Order[] {
  const compare = ownEntry(SORTS, query.get("sortKey") ?? "");
  if (!compare) return rows;
  const direction = query.get("sortDirection") === "desc" ? -1 : 1;
  return [...rows].sort((a, b) => compare(a, b) * direction);
}

/**
 * The orders a list query asks for: its search, its `filter_<column>` filters,
 * its sort, then the page its `offset` and `limit` name.
 */
export function listOrders(query: URLSearchParams) {
  const rows = sorted(
    orders.filter(
      (order) => matchesSearch(order, query) && matchesFilters(order, query),
    ),
    query,
  );
  const offset = Number(query.get("offset")) || 0;
  const limit = Number(query.get("limit")) || DEFAULT_PAGE_SIZE;
  return { results: rows.slice(offset, offset + limit), total: rows.length };
}
