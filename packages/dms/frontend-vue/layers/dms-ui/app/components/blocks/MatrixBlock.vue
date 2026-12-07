<script setup lang="ts">
import { computed, provide } from "vue";
import type {
  BlockConflictMode,
  BlockSaveMode,
} from "../../types/block-save.generated";
import MatrixCell from "../../build/components/matrix/MatrixCell.vue";
import { detach } from "../../build/composables/detach";
import { TABLE_CELL_RENDERERS } from "../../build/composables/table-view/tableCellRenderers";
import type { MatrixColumn } from "../../build/composables/matrix/matrixContext";
import type { TableViewConfig } from "../../composables/table-view/types";
import type { Data } from "../../types/table/base";
import { useMatrix } from "../../build/composables/matrix/useMatrix";

/**
 * An editable grid over a module's own routes (`Matrix`): a source table
 * (`TableView.fromSource`) whose cells are edited in place. It takes every
 * option of that table, and draws the table itself: toolbar, search, tabs,
 * column filters, pages, column preferences and row actions are the table's.
 * It adds the cells' editing, the save through `saveUrl` and the grid's
 * keyboard.
 */
interface MatrixBlockProps {
  /** The list route, as a source table serves it. */
  location: string;
  /** The table's built-in forms, which a source table serves empty. */
  formComponents: TableViewConfig<Data>["formComponents"];
  /** The table's columns; `editable: false` shuts one to edits. */
  columns: MatrixColumn[];
  /** The key of the row id, `_id` by default. */
  rowIdKey?: string;
  /** Field naming a row in the toasts and the review. */
  labelKey?: string;
  /** Route taking the changes. Without it the grid is read-only. */
  saveUrl?: string;
  /** When the changes reach the route; `immediate` by default. */
  saveMode?: BlockSaveMode;
  /** Lists the changes in a dialog before they are saved. */
  review?: boolean;
  /** Seconds the Saved toast offers Undo. */
  undoSeconds?: number;
  /** `detect`: the route answers a conflict when a cell moved meanwhile. `overwrite` by default. */
  conflicts?: BlockConflictMode;
}

defineOptions({ inheritAttrs: false });
const props = defineProps<MatrixBlockProps>();

const matrix = useMatrix({
  columns: () => props.columns,
  rowIdKey: () => props.rowIdKey,
  labelKey: () => props.labelKey,
  saveUrl: () => props.saveUrl,
  saveMode: () => props.saveMode,
  conflicts: () => props.conflicts,
  review: () => props.review,
  undoSeconds: () => props.undoSeconds,
});
provide(TABLE_CELL_RENDERERS, () =>
  Object.fromEntries(props.columns.map(({ id }) => [id, MatrixCell])),
);
const { core } = matrix.save;
const { t } = useI18n();

const hasSaveBar = computed(
  () => matrix.canSave.value && matrix.mode() === "staged",
);

const FOCUSED_EDITOR = "[data-cell-editor]";

/**
 * Ctrl+S: the cell being edited takes its value first, since the editor
 * commits as it loses the focus, then every edit the block can send is saved.
 */
function saveFromKeyboard(): void {
  if (!matrix.canSave.value) return;
  const { activeElement } = document;
  if (
    activeElement instanceof HTMLElement &&
    activeElement.closest(FOCUSED_EDITOR)
  ) {
    activeElement.blur();
    setTimeout(() => detach(core.requestSave()), 0);
    return;
  }
  detach(core.requestSave());
}

defineShortcuts({ meta_s: { usingInput: true, handler: saveFromKeyboard } });
</script>

<template>
  <div>
    <DmsTableView
      v-bind="{
        ...$attrs,
        location,
        formComponents,
        columns,
        rowIdKey,
        labelKey,
      }"
    />
    <DmsSaveBar
      v-if="hasSaveBar"
      class="mx-3"
      :dirty="core.count.value > 0"
      :saving="core.isSaving.value"
      :changes="[
        t(
          'dms.matrix.edits_count',
          { count: core.count.value },
          core.count.value,
        ),
      ]"
      :save-label="
        t(
          'dms.block_save.save_label',
          { count: core.sendable.value.length },
          core.sendable.value.length,
        )
      "
      :discard-label="t('dms.matrix.discard_all')"
      @save="detach(core.requestSave())"
      @discard="core.discardAll()"
    />
  </div>
</template>
