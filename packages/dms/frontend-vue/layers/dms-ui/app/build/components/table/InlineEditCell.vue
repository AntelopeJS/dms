<script setup lang="ts" generic="T extends Data">
import { computed, nextTick, useTemplateRef, watch } from "vue";
import { FlexRender, type CellContext } from "@tanstack/vue-table";
import type { Data } from "../../../types/table";
import type { FormFieldValue } from "../../../composables/form/types/value";
import type { CellMove } from "../../composables/cell-editing/cellEditor";
import type { TableInlineEdit } from "../../composables/table-view/useTableInlineEdit";
import CellEditor from "../cell-editing/CellEditor.vue";

/**
 * One cell of a grid that edits its values in place. A cell that cannot be
 * edited keeps its display. A switch or a checkbox saves as it toggles. With
 * `inputs: "always"` every editable cell is its input. With `hover` the cell
 * shows its value and opens its input on a click, Enter or F2. The input is
 * the shared `CellEditor`, which owns the keys and the save triggers.
 */
export interface InlineEditCellProps<T extends Data> {
  /** The cell, as the grid hands it to a `<column>-cell` slot. */
  cell: CellContext<T, unknown>;
  inlineEdit: TableInlineEdit<T>;
}

const props = defineProps<InlineEditCellProps<T>>();
const { t } = useI18n();

const CELL_ATTRIBUTE = "data-inline-edit-cell";
const DISPLAY_SELECTOR = '[data-inline-edit="display"]';
const FOCUSABLE_SELECTOR =
  "input, select, textarea, button, [tabindex]:not([tabindex='-1'])";
const DISPLAY_CONTROL_SELECTOR = "a, button";

const row = computed(() => props.cell.row.original);
const columnId = computed(() => props.cell.column.id);
const column = computed(() => props.inlineEdit.columnOf(columnId.value));
const isEditable = computed(() =>
  props.inlineEdit.isCellEditable(row.value, columnId.value),
);
const isEditing = computed(() =>
  props.inlineEdit.isEditing(row.value, columnId.value),
);
const isSaving = computed(() =>
  props.inlineEdit.isSaving(row.value, columnId.value),
);
const isInvalid = computed(() =>
  props.inlineEdit.isInvalid(row.value, columnId.value),
);
const isAlwaysInput = computed(() => props.inlineEdit.inputs === "always");

const columnDef = computed(() => props.cell.column.columnDef);
const textClass = computed(() =>
  columnDef.value.cellWrap
    ? "line-clamp-none whitespace-normal [overflow-wrap:anywhere]"
    : "line-clamp-1 text-ellipsis",
);

/** The cell as the grid draws it, with the value being saved in the row. */
const shownCell = computed<CellContext<T, unknown>>(() => {
  const saving = props.inlineEdit.pendingOf(row.value, columnId.value);
  const target = column.value;
  if (!saving || !target) return props.cell;
  const original = { ...row.value, [target.field.id]: saving.value };
  return { ...props.cell, row: { ...props.cell.row, original } };
});

const inputLabel = computed(() =>
  t("dms.table.inline_edit.cell", {
    column: columnDef.value.meta?.label ?? columnId.value,
    row: props.inlineEdit.rowLabel(row.value),
  }),
);
const status = computed(() =>
  isSaving.value ? t("dms.table.inline_edit.saving") : "",
);

const cellRoot = useTemplateRef<HTMLElement>("cellRoot");
const display = useTemplateRef<HTMLElement>("display");

/** An open cell's draft, else what the row holds or is saving. */
const inputValue = computed(() =>
  isEditing.value
    ? props.inlineEdit.draft.value
    : props.inlineEdit.valueOf(row.value, columnId.value),
);

/** Set once Enter, Escape or a pick ended an edit the keyboard was in. */
let shouldRefocus = false;

const start = () => props.inlineEdit.start(row.value, columnId.value);

const open = (event?: Event) => {
  const target = event?.target;
  if (target instanceof Element && target.closest(DISPLAY_CONTROL_SELECTOR))
    return;
  start();
};

const startOnFocus = () => {
  if (isAlwaysInput.value && !isEditing.value) start();
};

const setDraft = (value: FormFieldValue | undefined) => {
  if (!isEditing.value) start();
  props.inlineEdit.setDraft(value);
  if (column.value?.editor.commit === "pick") shouldRefocus = true;
};

const markEnter = (event: KeyboardEvent) => {
  if (event.key === "Enter" && event.defaultPrevented) shouldRefocus = true;
};

const cancel = () => {
  shouldRefocus = true;
  props.inlineEdit.cancel();
};

const toggle = (value: FormFieldValue | undefined) =>
  props.inlineEdit.toggle(row.value, columnId.value, value);

/** The cell of the same column on the nearest row above or below that has one. */
const adjacentCell = (move: Exclude<CellMove, "stay">): Element | undefined => {
  const step = move === "up" ? "previousElementSibling" : "nextElementSibling";
  let rowElement = cellRoot.value?.closest("tr")?.[step];
  while (rowElement) {
    const cells = rowElement.querySelectorAll(`[${CELL_ATTRIBUTE}]`);
    const found = [...cells].find(
      (element) => element.getAttribute(CELL_ATTRIBUTE) === columnId.value,
    );
    if (found) return found;
    rowElement = rowElement[step];
  }
  return undefined;
};

/** Opens a cell in hover mode, focuses its input otherwise. */
const moveTo = (target: Element) => {
  const shownValue = target.querySelector<HTMLElement>(DISPLAY_SELECTOR);
  if (shownValue) {
    shownValue.click();
    return;
  }
  target.querySelector<HTMLElement>(FOCUSABLE_SELECTOR)?.focus();
};

const onCommit = (move: CellMove) => {
  const neighbour = move === "stay" ? undefined : adjacentCell(move);
  const saved = props.inlineEdit.commit(row.value, columnId.value);
  if (neighbour) {
    shouldRefocus = false;
    moveTo(neighbour);
    return;
  }
  if (move !== "stay") shouldRefocus = true;
  void saved.then((isDone) => {
    if (!isDone) shouldRefocus = false;
  });
};

const isKeyboardHere = (): boolean => {
  const focused = document.activeElement;
  if (!focused || focused === document.body) return true;
  return !!cellRoot.value?.contains(focused);
};

const refocusTarget = (): HTMLElement | null | undefined =>
  isAlwaysInput.value
    ? cellRoot.value?.querySelector<HTMLElement>(FOCUSABLE_SELECTOR)
    : display.value;

watch(isEditing, (editing, wasEditing) => {
  if (editing || !wasEditing || !shouldRefocus) return;
  shouldRefocus = false;
  void nextTick(() => {
    const element = refocusTarget();
    if (element && isKeyboardHere()) element.focus();
  });
});
</script>

<template>
  <div v-if="!column || !isEditable" :class="textClass">
    <FlexRender :render="cell.column.columnDef.cell" :props="cell" />
  </div>

  <div
    v-else
    ref="cellRoot"
    :data-inline-edit-cell="columnId"
    class="min-w-0"
    @focusin="startOnFocus"
  >
    <CellEditor
      v-if="column.editor.commit === 'toggle'"
      :field="column.field"
      :editor="column.editor"
      :model-value="inlineEdit.valueOf(row, columnId) === true"
      :label="inputLabel"
      :disabled="isSaving"
      @update:model-value="toggle"
    >
      <UIcon
        v-if="isSaving"
        name="i-ph-spinner"
        class="text-dimmed size-3.5 animate-spin"
        role="img"
        :aria-label="t('dms.table.inline_edit.saving')"
      />
      <span class="sr-only" role="status">{{ status }}</span>
    </CellEditor>

    <CellEditor
      v-else-if="isAlwaysInput || isEditing"
      class="-mx-1.5"
      :field="column.field"
      :editor="column.editor"
      :model-value="inputValue"
      :label="inputLabel"
      :open="isEditing"
      :invalid="isInvalid"
      :disabled="isSaving"
      @update:model-value="setDraft"
      @commit="onCommit"
      @cancel="cancel"
      @keydown="markEnter"
    >
      <UIcon
        v-if="isSaving"
        name="i-ph-spinner"
        class="text-dimmed size-3.5 shrink-0 animate-spin"
        role="img"
        :aria-label="t('dms.table.inline_edit.saving')"
      />
      <span class="sr-only" role="status">{{ status }}</span>
    </CellEditor>

    <div
      v-else
      ref="display"
      role="button"
      tabindex="0"
      data-inline-edit="display"
      :aria-label="t('dms.table.inline_edit.start', { cell: inputLabel })"
      :aria-busy="isSaving || undefined"
      :title="
        isInvalid
          ? t('dms.table.inline_edit.not_saved')
          : t('dms.table.inline_edit.hint')
      "
      :class="[
        'hover:bg-elevated hover:ring-accented focus-visible:ring-primary -mx-1.5 flex min-h-7 cursor-text items-center gap-1.5 rounded-md px-1.5 outline-none hover:ring-1 hover:ring-inset focus-visible:ring-2',
        isInvalid && 'ring-error ring-1 ring-inset',
      ]"
      @click.stop="open"
      @dblclick.stop
      @keydown.enter.prevent="open()"
      @keydown.f2.prevent="open()"
    >
      <div :class="['min-w-0 flex-1', textClass]">
        <FlexRender :render="cell.column.columnDef.cell" :props="shownCell" />
      </div>
      <UIcon
        v-if="isSaving"
        name="i-ph-spinner"
        class="text-dimmed size-3.5 shrink-0 animate-spin"
        role="img"
        :aria-label="t('dms.table.inline_edit.saving')"
      />
      <UIcon
        v-else-if="isInvalid"
        name="i-ph-warning-circle"
        class="text-error size-3.5 shrink-0"
        role="img"
        :aria-label="t('dms.table.inline_edit.not_saved')"
      />
      <span class="sr-only" role="status">{{ status }}</span>
    </div>
  </div>
</template>
