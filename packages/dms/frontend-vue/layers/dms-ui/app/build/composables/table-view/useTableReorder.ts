import { get } from "@nuxt/ui/runtime/utils/index.js";
import type { ComputedRef, Ref } from "vue";
import type {
  TableViewDisplayReorder,
  TableViewListResponse,
  TableViewReorderConfig,
} from "../../../composables/table-view/types";
import { moveRow, positionOnPage, type ReorderRow } from "./utils/reorder";

export interface TableReorderOptions<T extends ReorderRow> {
  reorder: TableViewReorderConfig | undefined;
  /** The page listed; a move updates it in place. */
  data: Ref<TableViewListResponse<T> | null | undefined>;
  rowIdKey: string;
  location: string;
  /** What the table lists, as its list route reads it: the filters, the sort. */
  listQuery: () => Omit<TableQueryParams, "offset" | "limit">;
  api: ReturnType<typeof $fetch.create>;
  /** The caller may edit rows. */
  canEdit: ComputedRef<boolean>;
  /** A search, a filter or a tab narrows the rows. */
  isNarrowed: ComputedRef<boolean>;
  /** The display shown draws the rows in their order: the grid, the cards. */
  isOrderedDisplay: ComputedRef<boolean>;
  /** Lists the rows again, after a move failed. */
  refresh: () => Promise<void> | void;
  onError: (error: Parameters<ApiErrorPresenter["presentError"]>[0]) => void;
}

/** What the edit route answers a move: the rows it wrote, with their new positions. */
interface MoveAnswer {
  positions?: { id: string; value: number }[];
}

/**
 * Rows ordered by hand: a move updates the page at once and names the row's
 * new neighbours to the edit route, which knows the rows of the other pages
 * and answers the positions it wrote. The position sent serves an edit route
 * of the controller's own, which stores it as it is. Moving is off while
 * the rows are narrowed (the handle says how to turn it back on); on a
 * display that does not draw the rows in their order (the board, the
 * groups), or for a caller who may not edit, there is no handle at all.
 */
export function useTableReorder<T extends ReorderRow>(
  options: TableReorderOptions<T>,
) {
  const { reorder, data, rowIdKey } = options;
  const idOf = (row: T) => String(get(row, rowIdKey));

  const withPositions = (
    rows: T[],
    field: string,
    positions: { id: string; value: number }[],
  ): T[] => {
    const values = new Map(positions.map(({ id, value }) => [id, value]));
    return rows.map((row) => {
      const value = values.get(idOf(row));
      return value === undefined ? row : { ...row, [field]: value };
    });
  };

  const move = async (from: number, to: number) => {
    const page = data.value;
    if (!reorder || !page || from === to) return;
    const { field } = reorder;
    const moved = moveRow(page.results, from, to);
    const [row, previous, next] = [moved[to], moved[to - 1], moved[to + 1]];
    if (!row) return;
    const id = idOf(row);
    const value = positionOnPage(moved, to, field);
    data.value = {
      ...page,
      results: withPositions(moved, field, [{ id, value }]),
    };
    try {
      const { positions = [] } = await options.api<MoveAnswer>(
        `${options.location}/edit`,
        {
          method: "PUT",
          query: {
            ...options.listQuery(),
            sortKey: field,
            id,
            _after: previous && idOf(previous),
            _before: next && idOf(next),
          },
          body: { [field]: value },
        },
      );
      if (!data.value) return;
      data.value = {
        ...data.value,
        results: withPositions(data.value.results, field, positions),
      };
    } catch (error) {
      options.onError(error);
      await options.refresh();
    }
  };

  const state = computed<TableViewDisplayReorder | undefined>(() => {
    if (!reorder || !options.isOrderedDisplay.value || !options.canEdit.value) {
      return undefined;
    }
    return { enabled: !options.isNarrowed.value, move };
  });

  return { reorderState: state };
}
