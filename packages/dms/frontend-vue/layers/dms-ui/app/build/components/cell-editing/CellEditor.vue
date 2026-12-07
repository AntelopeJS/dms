<script setup lang="ts">
import { computed, onMounted, useTemplateRef, watch } from "vue";
import { onClickOutside, useEventListener } from "@vueuse/core";
import type { FormField } from "../../../composables/form/types/field";
import type { FormFieldValue } from "../../../composables/form/types/value";
import {
  cellArrowMove,
  type CellEditorSpec,
  type CellMove,
} from "../../composables/cell-editing/cellEditor";
import { processFieldI18n } from "../../utils/fieldOptionsI18n";
import { whenFocusable } from "../../utils/whenFocusable";

/**
 * The input of one edited cell, shared by the grids that edit cells in place:
 * the field's own DMS input, drawn small, with its label for assistive
 * technology only. The host holds the value (`v-model`), saves it on `commit`
 * and puts it back on `cancel`.
 *
 * Escape cancels, also from an open picker. Enter saves a typed value and
 * sends the keyboard to `enterMove`. ArrowUp and ArrowDown save a typed value
 * and move to the row above or below, so a number never steps by one. A pick
 * saves at once, and so does a toggle, which emits its value with the commit.
 * Focus leaving the cell, or a click outside it while it is `open`, saves
 * with the move `leave`. An open picker counts as inside the cell.
 */
export interface CellEditorProps {
  field: FormField;
  editor: CellEditorSpec;
  modelValue: FormFieldValue | undefined;
  /** Names the input: "Price of Oak standing desk". */
  label: string;
  /**
   * The cell holds an edit. Mounted open, the editor focuses its input and
   * opens its picker, as a cell opened by a click or Enter does; an input
   * drawn at rest is mounted closed and opens as it takes the focus.
   */
  open?: boolean;
  invalid?: boolean;
  disabled?: boolean;
  /** Where Enter sends the keyboard once it saved. */
  enterMove?: Exclude<CellMove, "leave">;
}

const props = withDefaults(defineProps<CellEditorProps>(), {
  open: false,
  invalid: false,
  disabled: false,
  enterMove: "stay",
});

const emit = defineEmits<{
  "update:modelValue": [value: FormFieldValue | undefined];
  commit: [move: CellMove];
  cancel: [];
}>();

const POPPER_SELECTOR = "[data-reka-popper-content-wrapper]";
const FOCUSABLE_SELECTOR =
  "input, select, textarea, button, [tabindex]:not([tabindex='-1'])";
const FOCUS_WAIT_MS = 3_000;
/** A switch's or a checkbox's own text, which the column header gives. */
const TOGGLE_TEXT_OPTIONS: ReadonlySet<string> = new Set([
  "label",
  "description",
]);
const HIDDEN_LABEL_UI = { label: "sr-only", container: "" };

const { processI18n } = useTranslation();
const root = useTemplateRef<HTMLElement>("root");
const isMountedOpen = props.open;
/** Set once a key, a pick or a toggle ended the edit, until focus returns. */
let isClosing = false;

const input = computed(() =>
  resolveDmsComponent(props.field.component.componentName),
);

const inputOptions = computed(() => {
  const options =
    processFieldI18n(props.field, processI18n).component.options ?? {};
  if (props.editor.commit === "toggle") {
    return Object.fromEntries(
      Object.entries(options).filter(([key]) => !TOGGLE_TEXT_OPTIONS.has(key)),
    );
  }
  if (props.editor.opensPicker === "defaultOpen" && isMountedOpen) {
    return { ...options, deselectable: false, defaultOpen: true };
  }
  return options;
});

const invalidProps = computed(() =>
  props.invalid ? { color: "error", highlight: true } : {},
);

const isWithinCell = (element: EventTarget | null): boolean =>
  element instanceof Element &&
  (!!root.value?.contains(element) || !!element.closest(POPPER_SELECTOR));

const end = (move: CellMove, target?: EventTarget | null) => {
  isClosing = true;
  if (target instanceof HTMLElement) target.blur();
  emit("commit", move);
};

const cancel = () => {
  isClosing = true;
  emit("cancel");
};

const onUpdate = (value: FormFieldValue | undefined) => {
  emit("update:modelValue", value);
  if (props.editor.commit !== "type") end("stay");
};

const onArrowKey = (event: KeyboardEvent) => {
  const move = cellArrowMove(event, props.editor);
  if (!move) return;
  event.preventDefault();
  event.stopPropagation();
  end(move, event.target);
};

const onKeydown = (event: KeyboardEvent) => {
  if (event.isComposing || event.defaultPrevented) return;
  if (event.key === "Escape") {
    event.stopPropagation();
    cancel();
    return;
  }
  if (event.key !== "Enter" || props.editor.commit !== "type") return;
  if (event.altKey || event.shiftKey) return;
  event.preventDefault();
  end(props.enterMove, event.target);
};

const onFocusOut = (event: FocusEvent) => {
  if (isClosing || isWithinCell(event.relatedTarget)) return;
  setTimeout(() => {
    if (!isClosing) end("leave");
  }, 0);
};

const onPickerEscape = (event: KeyboardEvent) => {
  if (event.key !== "Escape" || !props.open) return;
  if (event.target instanceof Element && event.target.closest(POPPER_SELECTOR))
    cancel();
};

useEventListener(document, "keydown", onPickerEscape, { capture: true });

onClickOutside(
  root,
  () => {
    if (props.open && !isClosing) end("leave");
  },
  { ignore: [POPPER_SELECTOR] },
);

const focusInput = async (shouldOpenPicker: boolean) => {
  if (!root.value) return;
  if (shouldOpenPicker && props.editor.opensPicker === "defaultOpen") return;
  const element = await whenFocusable(
    root.value,
    FOCUSABLE_SELECTOR,
    FOCUS_WAIT_MS,
  );
  if (!element || !props.open) return;
  element.focus();
  if (element instanceof HTMLInputElement) element.select();
  if (shouldOpenPicker && props.editor.opensPicker === "click") element.click();
};

onMounted(() => {
  if (props.open) void focusInput(true);
});

watch(
  () => props.invalid,
  (invalid) => {
    if (invalid && props.open) void focusInput(false);
  },
);
</script>

<template>
  <div
    ref="root"
    class="flex min-w-0 items-center gap-1.5"
    data-cell-editor
    :aria-busy="props.disabled || undefined"
    @keydown.capture="onArrowKey"
    @keydown="onKeydown"
    @focusin="isClosing = false"
    @focusout="onFocusOut"
    @click.stop
    @dblclick.stop
  >
    <UFormField
      :label="props.label"
      :ui="HIDDEN_LABEL_UI"
      class="min-w-0 flex-1"
    >
      <component
        :is="input"
        :model-value="props.modelValue"
        size="sm"
        class="w-full"
        :disabled="props.disabled"
        :aria-invalid="props.invalid || undefined"
        v-bind="{ ...inputOptions, ...invalidProps }"
        @update:model-value="onUpdate"
      />
    </UFormField>
    <slot />
  </div>
</template>
