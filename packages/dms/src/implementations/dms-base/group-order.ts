import type { RequestContext } from "@antelopejs/interface-api";
import { assert } from "@antelopejs/interface-api-util";
import type { Parameters } from "@antelopejs/interface-data-api/components";
import type {
  DataAPIMeta,
  StoredRow,
} from "@antelopejs/interface-data-api/metadata";
import type {
  Stream,
  ValueProxy,
  ValueProxyOrValue,
} from "@antelopejs/interface-database";
import { MAX_GROUP_ORDER_VALUES } from "@antelopejs/interface-dms/base/table-view/internal/group-order";
import { z } from "zod";

/**
 * The list query parameter of the `grouped` display's `order`: a JSON array
 * of the sorted field's values, the order its groups are listed in.
 */
const GROUP_ORDER_KEY = "groupOrder";

const HTTP_BAD_REQUEST = 400;
const DESCENDING = "desc";

/** The values a group order lists: 1 to {@link MAX_GROUP_ORDER_VALUES} scalars. */
export const groupOrderSchema = z
  .array(z.union([z.string(), z.number(), z.boolean()]))
  .min(1)
  .max(MAX_GROUP_ORDER_VALUES);

type GroupValue = z.infer<typeof groupOrderSchema>[number];

/** The sorted field and its values, in the order the groups are listed. */
interface GroupOrder {
  field: string;
  values: GroupValue[];
}

function parseGroupOrder(raw: string): GroupValue[] {
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    assert(false, HTTP_BAD_REQUEST, `${GROUP_ORDER_KEY} is not JSON.`);
  }
  const parsed = groupOrderSchema.safeParse(json);
  assert(
    parsed.success,
    HTTP_BAD_REQUEST,
    `${GROUP_ORDER_KEY} must list 1 to ${MAX_GROUP_ORDER_VALUES} strings, numbers or booleans.`,
  );
  return parsed.data;
}

/**
 * The group order a list request asks for, on the field it sorts on: that
 * field must be sortable and among the fields the rows answer. Reversed when
 * the sort is descending.
 */
export function readGroupOrder(
  reqCtx: RequestContext,
  params: Parameters.ListParameters,
  meta: DataAPIMeta,
  pluck: Set<string> | undefined,
): GroupOrder | undefined {
  const raw = reqCtx.url.searchParams.get(GROUP_ORDER_KEY);
  if (raw === null) return undefined;
  const field = params.sortKey;
  assert(
    field && meta.fields[field]?.sortable && (!pluck || pluck.has(field)),
    HTTP_BAD_REQUEST,
    `${GROUP_ORDER_KEY} orders the values of the sorted field: sort on a sortable, listed field.`,
  );
  const values = parseGroupOrder(raw);
  return {
    field,
    values: params.sortDirection === DESCENDING ? values.reverse() : values,
  };
}

type Condition = ValueProxyOrValue<boolean>;

/**
 * The selection of each group, in order: one per value, then the rows holding
 * none of them or no value at all.
 */
function groupSelections(
  query: Stream<StoredRow>,
  { field, values }: GroupOrder,
): Stream<StoredRow>[] {
  const valueOf = (row: ValueProxy<StoredRow>) => row.key(field).default(null);
  const listed = values.map((value) =>
    query.filter((row): Condition => valueOf(row).eq(value)),
  );
  const others = query.filter((row): Condition => {
    const unlisted = values
      .slice(1)
      .reduce<ValueProxy<boolean>>(
        (all, value) => all.and(valueOf(row).ne(value)),
        valueOf(row).ne(values[0]),
      );
    return valueOf(row).eq(null).or(unlisted);
  });
  return [...listed, others];
}

/** The rows of a page of one selection. */
export interface PageWindow {
  offset: number;
  limit: number;
}

/**
 * The page `window` of `query` with its groups listed in `order`: the part
 * of each group the window covers, each read by `readPage` and sorted as
 * `query` is, one group after the other.
 */
export async function listGroupedPage<Row>(
  query: Stream<StoredRow>,
  order: GroupOrder,
  window: PageWindow,
  readPage: (selection: Stream<StoredRow>, page: PageWindow) => Promise<Row[]>,
): Promise<Row[]> {
  const selections = groupSelections(query, order);
  const counts = await Promise.all(
    selections.map((selection) => selection.count().run()),
  );
  const reads: Promise<Row[]>[] = [];
  let skip = window.offset;
  let left = window.limit;
  selections.forEach((selection, index) => {
    const count = counts[index];
    if (left <= 0) return;
    if (skip >= count) {
      skip -= count;
      return;
    }
    const taken = Math.min(left, count - skip);
    reads.push(readPage(selection, { offset: skip, limit: taken }));
    skip = 0;
    left -= taken;
  });
  return (await Promise.all(reads)).flat();
}
