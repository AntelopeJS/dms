<script setup lang="ts">
import {
  computed,
  nextTick,
  onMounted,
  provide,
  ref,
  useTemplateRef,
  watch,
} from "vue";
import { onClickOutside, useEventListener } from "@vueuse/core";
import type { FormField } from "../../../composables/form/types/field";
import type { FormFieldValue } from "../../../composables/form/types/value";
import { FORM_CONTROL_ERRORS_KEY } from "../../composables/form/formControlErrors";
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
 * Escape cancels, also from an open picker. The input then draws the host's
 * value again, and keeps the keyboard when it had it. Enter saves a typed
 * value and sends the keyboard to `enterMove`. ArrowUp and ArrowDown save a
 * typed value and move to the row above or below, so a number never steps by
 * one. After Enter or an arrow, the input takes the keyboard back while it is
 * still drawn and nothing else has the focus, so a refused value stays
 * editable.
 *
 * A pick saves at once and never clears the value: picking the current option
 * or day again changes nothing. A toggle saves at once and emits its value
 * with the commit. Focus leaving the cell, or a click outside it while it is
 * `open`, saves with the move `leave`. An open picker counts as inside the
 * cell. A value the input cannot read (a duration typed wrong) is not saved:
 * Enter keeps it in the input, marked invalid, and leaving the cell cancels it.
 */
export interface CellEditorProps {
  field: FormField;
  editor: CellEditorSpec;
  modelValue: FormFieldValue | undefined;
  /** Names the input: "Price of Oak standing desk". */
  label: string;
  /**
   * The cell holds an edit. Mounted open, the editor focuses its input and
   * opens its picker, as a cell opened by a click or Enter does. An input
   * drawn at rest is mounted closed and opens as it takes the focus.
   */
  open?: boolean;
  /**
   * The host refused the value. The input takes the keyboard back when the
   * keyboard is still in the cell or nowhere, never from where the user went.
   */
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
/** A control the user types into, focused before a swatch or a menu button. */
const TEXT_SELECTOR =
  "input:not([type='hidden']):not([type='checkbox']):not([type='radio']), textarea";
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
/** Bumped on a cancel: the input is drawn again from `modelValue`. */
const inputKey = ref(0);
/** What the input could not read, as it reports it. */
const controlError = ref<string>();
/** Set once a key, a pick or a toggle ended the edit, until focus returns. */
let isClosing = false;
/**
 * Set from a cancel until the input is drawn again. A browser blurs the input
 * it removes, and a number field then applies the text it held.
 */
let isDiscarding = false;

provide(FORM_CONTROL_ERRORS_KEY, {
  report: (_fieldId, message) => {
    controlError.value = message;
  },
});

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
  if (props.editor.opensPicker !== "defaultOpen") return options;
  return isMountedOpen
    ? { ...options, deselectable: false, defaultOpen: true }
    : { ...options, deselectable: false };
});

const isInvalid = computed(() => props.invalid || !!controlError.value);

const invalidProps = computed(() =>
  isInvalid.value ? { color: "error", highlight: true } : {},
);

const isWithinCell = (element: EventTarget | null): boolean =>
  element instanceof Element &&
  (!!root.value?.contains(element) || !!element.closest(POPPER_SELECTOR));

/** No element holds the focus, or one inside the cell does. */
const isKeyboardHere = (): boolean => {
  const focused = document.activeElement;
  if (!focused || focused === document.body) return true;
  return !!root.value?.contains(focused);
};

/** The control the keyboard goes to: the typed one when there is one. */
const focusTarget = async (): Promise<HTMLElement | undefined> => {
  if (!root.value) return undefined;
  const first = await whenFocusable(
    root.value,
    FOCUSABLE_SELECTOR,
    FOCUS_WAIT_MS,
  );
  return root.value?.querySelector<HTMLElement>(TEXT_SELECTOR) ?? first;
};

const focusInput = async (shouldOpenPicker: boolean) => {
  if (shouldOpenPicker && props.editor.opensPicker === "defaultOpen") return;
  const element = await focusTarget();
  if (!element || !root.value?.isConnected) return;
  element.focus();
  if (element instanceof HTMLInputElement) element.select();
  if (shouldOpenPicker && props.editor.opensPicker === "click") element.click();
};

/** Gives the keyboard back to the input while it is drawn and nothing has it. */
const keepKeyboard = () =>
  nextTick(() => {
    if (root.value?.isConnected && isKeyboardHere()) void focusInput(false);
  });

const discard = () => {
  isClosing = true;
  isDiscarding = true;
  const hadKeyboard = !!root.value?.contains(document.activeElement);
  inputKey.value += 1;
  emit("cancel");
  void nextTick(() => {
    isDiscarding = false;
  });
  if (hadKeyboard) void keepKeyboard();
};

const end = (move: CellMove, target?: EventTarget | null) => {
  isClosing = true;
  if (target instanceof HTMLElement) target.blur();
  if (controlError.value) {
    isClosing = false;
    void keepKeyboard();
    return;
  }
  emit("commit", move);
  if (move !== "leave") void keepKeyboard();
};

const onUpdate = (value: FormFieldValue | undefined) => {
  if (isDiscarding) return;
  const isClearedByPick =
    props.editor.commit === "pick" && (value === undefined || value === null);
  if (!isClearedByPick) emit("update:modelValue", value);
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
    discard();
    return;
  }
  if (event.key !== "Enter" || props.editor.commit !== "type") return;
  if (event.altKey || event.shiftKey) return;
  event.preventDefault();
  end(props.enterMove, event.target);
};

const leave = () => {
  if (isClosing) return;
  if (controlError.value) discard();
  else end("leave");
};

const onFocusOut = (event: FocusEvent) => {
  if (isClosing || isWithinCell(event.relatedTarget)) return;
  setTimeout(leave, 0);
};

const onPickerEscape = (event: KeyboardEvent) => {
  if (event.key !== "Escape" || !props.open) return;
  if (event.target instanceof Element && event.target.closest(POPPER_SELECTOR))
    discard();
};

useEventListener("keydown", onPickerEscape, { capture: true });

onClickOutside(
  root,
  () => {
    if (props.open) leave();
  },
  { ignore: [POPPER_SELECTOR] },
);

onMounted(() => {
  if (props.open) void focusInput(true);
});

watch(
  () => props.invalid,
  (invalid) => {
    if (invalid && props.open && isKeyboardHere()) void focusInput(false);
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
      :name="props.field.id"
      :ui="HIDDEN_LABEL_UI"
      class="min-w-0 flex-1"
    >
      <component
        :is="input"
        :key="inputKey"
        :model-value="props.modelValue"
        size="sm"
        class="w-full"
        :disabled="props.disabled"
        :aria-invalid="isInvalid || undefined"
        v-bind="{ ...inputOptions, ...invalidProps }"
        @update:model-value="onUpdate"
      />
    </UFormField>
    <slot />
  </div>
</template>
