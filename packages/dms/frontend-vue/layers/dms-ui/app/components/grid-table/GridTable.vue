<script setup lang="ts">
import { type HTMLAttributes, type Slot, computed, normalizeClass } from "vue";
import { tv } from "../../build/utils/tv";
import { atomTheme } from "../../build/atoms/themeOverride";
import { EYEBROW_CLASS } from "../../build/utils/eyebrow";

interface GridTableProps {
  /** Classes merged over the table's own. */
  class?: HTMLAttributes["class"];
}

interface GridTableSlots {
  /** The header rows: `<tr>` elements with `<th>` cells. Without it, the table draws no `<thead>`. */
  thead?: () => ReturnType<Slot>;
  /** The body rows: `<tr>` elements, each with the attributes, listeners and context menu the caller gives it. */
  tbody?: () => ReturnType<Slot>;
}

const props = withDefaults(defineProps<GridTableProps>(), {
  class: undefined,
});
const slots = defineSlots<GridTableSlots>();

const theme = tv({
  slots: {
    root: "w-full text-md",
    thead: `${EYEBROW_CLASS} border-b-thin border-default text-dimmed [:where(&)_th]:text-start [:where(&)_th]:font-semibold`,
    tbody: "divide-y-thin divide-(--ui-border-muted)",
  },
});

const gridTable = atomTheme("gridTable", theme);
const ui = computed(() => gridTable());
</script>

<template>
  <table
    :class="ui.root({ class: normalizeClass(props.class) })"
    data-dms-atom="gridTable"
  >
    <thead v-if="slots.thead" :class="ui.thead()">
      <slot name="thead" />
    </thead>
    <tbody :class="ui.tbody()">
      <slot name="tbody" />
    </tbody>
  </table>
</template>
