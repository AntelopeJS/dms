<script setup lang="ts">
import {
  computed,
  onBeforeUnmount,
  ref,
  useId,
  watch,
  type ComponentPublicInstance,
} from "vue";
import type { Column, Row, Table } from "@tanstack/vue-table";
import { useComposedText } from "#dms-core/app/composables/translation/useComposedText";
import type { JsonValue } from "#dms-core/app/types/json";
import { ownValue } from "#dms-core/app/utils/own-value";
import type { FormFieldValue } from "../../../composables/form/types/value";
import type { CellMove } from "../../composables/cell-editing/cellEditor";
import type { SaveEdit } from "../../composables/block-save/saveTypes";
import { useMatrixContext } from "../../composables/matrix/matrixContext";
import {
  findMatrixCell,
  isMatrixMoveKey,
  moveMatrixFocus,
  type MatrixCellAddress,
} from "../../composables/matrix/matrixNavigation";
import {
  cellStateOf,
  jsonEquals,
  jsonOf,
  matrixKey,
} from "../../composables/matrix/matrixValues";
import type { MatrixChange } from "../../../types/matrix.generated";
import type { Data } from "../../../types/table/base";
import { DMS_TONE_SOFT } from "../../utils/tone";
import CellEditor from "../cell-editing/CellEditor.vue";

/**
 * One cell of a Matrix, drawn in the slot of its column: the value the user
 * sees (the pending edit's, else the one the last save answered, else the
 * listed one) through its DataType, tinted by the tone the route gives the
 * cell, and what its edit is going through. Enter, Space, F2 or a double-click
 * opens the shared cell editor; its commit records the change on the block's save.
 * The cell is a stop of the grid's keyboard: arrows, Home, End, PageUp,
 * PageDown and Tab move the focus from cell to cell.
 */
interface MatrixCellProps {
  table: Table<Data>;
  row: Row<Data>;
  column: Column<Data>;
}

const props = defineProps<MatrixCellProps>();

const matrix = useMatrixContext();
const { t } = useI18n();
const { processText } = useComposedText();

const rowId = computed(() => props.row.id);
const columnId = computed(() => props.column.id);
const address = computed<MatrixCellAddress>(() => ({
  rowId: rowId.value,
  columnId: columnId.value,
}));
const spec = computed(() => matrix.specOf(columnId.value));
const listed = computed(() => props.row.original);
const shown = computed(() => matrix.save.shownRow(rowId.value, listed.value));
const state = computed(() => cellStateOf(shown.value, columnId.value));
const stored = computed(() => jsonOf(ownValue(shown.value, columnId.value)));
const edit = computed<SaveEdit<MatrixChange, JsonValue> | undefined>(() =>
  matrix.save.core.editOf(matrixKey(rowId.value, columnId.value)),
);
const value = computed(() => {
  const current = edit.value;
  if (!current) return stored.value;
  return current.status === "saving" && current.queued !== undefined
    ? current.queued.value
    : current.change.value;
});
const isEditable = computed(() =>
  matrix.isEditable(columnId.value, shown.value),
);
const isEditing = computed(() =>
  matrix.focus.isEditing(rowId.value, columnId.value),
);
const isTabStop = computed(() =>
  matrix.isTabStop(props.table, rowId.value, columnId.value),
);
const rowLabel = computed(() => matrix.rowLabel(rowId.value, listed.value));
const label = computed(() =>
  t("dms.matrix.cell_label", {
    column: spec.value?.header ?? columnId.value,
    row: rowLabel.value,
  }),
);
const valueLabel = computed(() =>
  t("dms.matrix.cell_value", {
    column: spec.value?.header ?? columnId.value,
    row: rowLabel.value,
    value: matrix.textOf(columnId.value, value.value),
  }),
);
const hasOldValue = computed(
  () =>
    edit.value !== undefined &&
    edit.value.status !== "conflict" &&
    !jsonEquals(edit.value.change.previous, value.value),
);

const failure = computed(() => {
  const current = edit.value;
  if (current?.status !== "refused" && current?.status !== "conflict")
    return undefined;
  return current.message === undefined
    ? undefined
    : processText(current.message);
});
const status = computed(() => edit.value?.status);
const note = computed(() => {
  const current = edit.value;
  if (!current) return undefined;
  if (current.status === "refused")
    return failure.value === undefined
      ? t("dms.block_save.status_refused")
      : `${t("dms.block_save.status_refused")}: ${failure.value}`;
  if (current.status === "conflict")
    return failure.value ?? t("dms.block_save.status_conflict");
  if (current.status === "saving") return t("dms.matrix.saving");
  return t("dms.matrix.staged", {
    value: matrix.textOf(columnId.value, current.change.previous),
  });
});
const STATUS_ICONS = {
  saving: "i-ph-circle-notch",
  refused: "i-ph-warning-circle",
  conflict: "i-ph-git-diff",
  staged: undefined,
} as const;
const icon = computed(() =>
  status.value ? STATUS_ICONS[status.value] : undefined,
);

const STATUS_TONES = {
  staged: DMS_TONE_SOFT.warning,
  saving: DMS_TONE_SOFT.neutral,
  refused: DMS_TONE_SOFT.error,
  conflict: DMS_TONE_SOFT.warning,
} as const;
const tint = computed(() => {
  if (status.value) return STATUS_TONES[status.value];
  return state.value.tone ? DMS_TONE_SOFT[state.value.tone] : undefined;
});
const isWrapped = computed(() => props.column.columnDef.cellWrap === true);

/** What `renderValue` draws for the cell, as a component so it re-draws with the value. */
const Shown = () =>
  matrix.render(
    columnId.value,
    value.value,
    edit.value
      ? { ...shown.value, [columnId.value]: value.value }
      : shown.value,
  );
const Old = () =>
  matrix.render(columnId.value, edit.value?.change.previous, shown.value);

watch(
  () => [rowId.value, columnId.value, listed.value] as const,
  ([id, column, row], previous) => {
    if (previous) matrix.save.unseen(previous[0], previous[1]);
    matrix.save.seen(id, column, row);
  },
  { immediate: true },
);
onBeforeUnmount(() => matrix.save.unseen(rowId.value, columnId.value));

const draft = ref<FormFieldValue | undefined>();
const noteId = useId();

/** What the cell held when its edit began: a live refresh may change it since. */
interface EditStart {
  value: JsonValue;
  stored: JsonValue;
}
let opened: EditStart | undefined;

const currentStart = (): EditStart => ({
  value: value.value,
  stored:
    edit.value?.status === "saving" ? edit.value.change.value : stored.value,
});

function commitValue(next: JsonValue, start: EditStart): void {
  if (jsonEquals(next, start.value)) return;
  matrix.record(
    {
      rowId: rowId.value,
      columnId: columnId.value,
      value: next,
      previous: start.stored,
    },
    rowLabel.value,
  );
}

function startEdit(): void {
  if (!isEditable.value || !spec.value?.editor) return;
  const start = currentStart();
  if (spec.value.editor.commit === "toggle") {
    commitValue(start.value !== true, start);
    return;
  }
  opened = start;
  draft.value = start.value;
  matrix.focus.editing.value = address.value;
}

const MOVE_KEYS: Record<Exclude<CellMove, "stay" | "leave">, string> = {
  up: "ArrowUp",
  down: "ArrowDown",
};

/** Closes the editor and puts the keyboard where `move` says; on `leave` it already went elsewhere. */
function endEdit(move: CellMove): void {
  matrix.focus.editing.value = null;
  if (move === "leave") return;
  const key = move === "stay" ? undefined : MOVE_KEYS[move];
  const target = key
    ? moveMatrixFocus(matrix.focusOrderOf(props.table), address.value, key)
    : null;
  matrix.focus.focusCell(target ?? address.value);
}

function onCommit(move: CellMove): void {
  commitValue(jsonOf(draft.value), opened ?? currentStart());
  endEdit(move);
}

/** Whether the cell at `at` takes an edit, as the table draws its row now. */
function editableAmong(rows: Map<string, Data>) {
  return (at: MatrixCellAddress): boolean => {
    const original = rows.get(at.rowId);
    return (
      original !== undefined &&
      matrix.isEditable(at.columnId, matrix.save.shownRow(at.rowId, original))
    );
  };
}

function onTab(event: KeyboardEvent): void {
  const target = findMatrixCell(
    matrix.focusOrderOf(props.table),
    address.value,
    event.shiftKey ? -1 : 1,
    editableAmong(
      new Map(
        props.table.getRowModel().rows.map((row) => [row.id, row.original]),
      ),
    ),
  );
  if (!target) return;
  event.preventDefault();
  matrix.focus.focusCell(target);
}

function onKeydown(event: KeyboardEvent): void {
  if (event.target !== event.currentTarget || event.isComposing) return;
  if (["Enter", " ", "F2"].includes(event.key)) {
    if (!isEditable.value) return;
    event.preventDefault();
    startEdit();
  } else if (event.key === "Tab" && !event.ctrlKey && !event.altKey) {
    onTab(event);
  } else if (isMatrixMoveKey(event.key) && !event.altKey) {
    const target = moveMatrixFocus(
      matrix.focusOrderOf(props.table),
      address.value,
      event.key,
      event.ctrlKey || event.metaKey,
    );
    event.preventDefault();
    if (target) matrix.focus.focusCell(target);
  }
}

const bindElement = (
  element: Element | ComponentPublicInstance | null,
): void => {
  matrix.focus.register(
    rowId.value,
    columnId.value,
    element instanceof HTMLElement ? element : null,
  );
};
</script>

<template>
  <CellEditor
    v-if="isEditing && spec?.editor"
    v-model="draft"
    :field="spec.field"
    :editor="spec.editor"
    :label="label"
    open
    :invalid="status === 'refused'"
    @commit="onCommit"
    @cancel="endEdit('stay')"
  />
  <div
    v-else
    :ref="bindElement"
    data-matrix-cell
    :data-row-id="rowId"
    :data-column-id="columnId"
    :data-state="status"
    role="button"
    :tabindex="isTabStop ? 0 : -1"
    :aria-label="valueLabel"
    :aria-disabled="isEditable ? undefined : true"
    :aria-busy="status === 'saving' || undefined"
    :aria-describedby="note ? noteId : undefined"
    :title="failure ?? note"
    :class="[
      'focus-visible:ring-primary flex min-w-0 items-center gap-1.5 rounded-md px-1.5 py-1 outline-none focus-visible:ring-2',
      tint,
      isEditable && 'cursor-text',
    ]"
    @focus="matrix.focus.active.value = address"
    @keydown="onKeydown"
    @dblclick="startEdit"
  >
    <s v-if="hasOldValue" class="text-dimmed shrink-0 line-through">
      <Old />
    </s>
    <span
      :class="[
        'min-w-0 flex-1',
        isWrapped
          ? 'line-clamp-none break-words whitespace-normal'
          : 'line-clamp-1 text-ellipsis',
      ]"
    >
      <Shown />
    </span>
    <UIcon
      v-if="icon"
      :name="icon"
      :class="['size-4 shrink-0', status === 'saving' && 'animate-spin']"
    />
    <span v-if="note" :id="noteId" class="sr-only">
      {{ note }}
    </span>
  </div>
</template>
