<script setup lang="ts">
import { type HTMLAttributes, type Slot, computed, normalizeClass } from "vue";
import { tv } from "../../build/utils/tv";
import { atomTheme } from "../../build/atoms/themeOverride";

interface RowButtonProps {
  /** The native button type; a row button never submits a form unless asked to. */
  type?: "button" | "submit" | "reset";
  /** Stops the click, keeps the row in the page and dims it. */
  disabled?: boolean;
  /** Classes merged over the root's, a conflicting one replacing the root's own. */
  class?: HTMLAttributes["class"];
}

interface RowButtonSlots {
  /** The row: any content, laid out on one line. */
  default?: () => ReturnType<Slot>;
}

const props = withDefaults(defineProps<RowButtonProps>(), {
  type: "button",
  disabled: false,
  class: undefined,
});
defineSlots<RowButtonSlots>();

const theme = tv({
  slots: {
    root: "flex w-full min-w-0 cursor-pointer items-center gap-3 text-start transition-colors hover:bg-elevated focus-visible:outline-primary focus-visible:outline-2 focus-visible:-outline-offset-2 disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:bg-transparent",
  },
});

const rowButton = atomTheme("rowButton", theme);
const ui = computed(() => rowButton());
const rootClass = computed(() =>
  ui.value.root({ class: normalizeClass(props.class) }),
);
</script>

<template>
  <button
    :type="type"
    :disabled="disabled"
    :class="rootClass"
    data-dms-atom="rowButton"
  >
    <slot />
  </button>
</template>
