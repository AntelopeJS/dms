import { get } from "@nuxt/ui/runtime/utils/index.js";
import type { ComputedRef, Ref } from "vue";
import type {
  TableViewDisplayReorder,
  TableViewListResponse,
  TableViewReorderConfig,
} from "../../../composables/table-view/types";
import { moveRow, reorderEdits, type ReorderRow } from "./utils/reorder";

export interface TableReorderOptions<T extends ReorderRow> {
  reorder: TableViewReorderConfig | undefined;
  /** The page listed; a move updates it in place. */
  data: Ref<TableViewListResponse<T> | null | undefined>;
  rowIdKey: string;
  location: string;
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

/**
 * Rows ordered by hand: a move updates the page at once and saves, by a
 * partial edit, only the rows whose position changed. Moving is off while
 * the rows are narrowed (the handle says how to turn it back on); on a
 * display that does not draw the rows in their order (the board, the
 * groups), or for a caller who may not edit, there is no handle at all.
 */
export function useTableReorder<T extends ReorderRow>(
  options: TableReorderOptions<T>,
) {
  const { reorder, data, rowIdKey } = options;

  const save = (field: string, edits: { id: string; value: number }[]) =>
    Promise.all(
      edits.map(({ id, value }) =>
        options.api(`${options.location}/edit`, {
          method: "PUT",
          query: { id },
          body: { [field]: value },
        }),
      ),
    );

  const move = async (from: number, to: number) => {
    const page = data.value;
    if (!reorder || !page || from === to) return;
    const moved = moveRow(page.results, from, to);
    const edits = reorderEdits(moved, to, reorder.field, rowIdKey, {
      before: page.offset > 0,
      after: page.offset + moved.length < page.total,
    });
    const values = new Map(edits.map((edit) => [edit.id, edit.value]));
    data.value = {
      ...page,
      results: moved.map((row) => {
        const value = values.get(String(get(row, rowIdKey)));
        return value === undefined ? row : { ...row, [reorder.field]: value };
      }),
    };
    try {
      await save(reorder.field, edits);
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
