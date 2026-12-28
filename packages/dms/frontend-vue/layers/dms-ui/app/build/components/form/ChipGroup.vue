<script setup lang="ts">
import { computed } from "vue";
import { moveRadio, radioTabindex } from "../../utils/radioKeys";
import { tv } from "../../utils/tv";
import { atomTheme } from "../../atoms/themeOverride";
import { atomMarker } from "../../atoms/marker";

/** One chip: its value, its label and, optionally, a mono count after it. */
export interface ChipGroupItem {
  value: string;
  label: string;
  count?: number;
}

interface ChipGroupProps {
  items: readonly ChipGroupItem[];
  /** The picked values. */
  selected: readonly string[];
  /** Accessible name of the group. */
  label: string;
  /** Several chips can be picked, each toggled on its own. */
  multiple?: boolean;
  disabled?: boolean;
  /** Rings the chips not picked in the error ink. */
  invalid?: boolean;
}

const props = withDefaults(defineProps<ChipGroupProps>(), {
  multiple: false,
  disabled: false,
  invalid: false,
});

const emit = defineEmits<{
  /** A chip was pressed: picked, or toggled when `multiple`. */
  pick: [value: string];
}>();

const CHECK_ICON = "i-ph-check";

const theme = tv({
  slots: {
    root: "flex flex-wrap gap-1.5",
    chip: "focus-visible:outline-primary inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-pill border-thin px-2.75 text-xs font-medium whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-offset-2",
    count: "font-label text-2xs text-dimmed",
  },
  variants: {
    picked: {
      true: {
        chip: "border-primary bg-primary/10 text-primary hover:bg-primary/10 font-semibold",
        count: "text-primary opacity-70",
      },
      false: {
        chip: "border-accented text-toned hover:bg-elevated hover:text-highlighted",
      },
    },
    invalid: { true: "" },
    disabled: {
      true: { chip: "cursor-not-allowed opacity-40 disabled:opacity-40" },
    },
  },
  compoundVariants: [
    { picked: false, invalid: true, class: { chip: "border-error" } },
  ],
});

const chipGroup = atomTheme("chipGroup", theme);

const pickedValues = computed(() => new Set(props.selected));
const isPicked = (item: ChipGroupItem) => pickedValues.value.has(item.value);
const ui = (item: ChipGroupItem) =>
  chipGroup({
    picked: isPicked(item),
    invalid: props.invalid,
    disabled: props.disabled,
  });

const groupRole = computed(() => (props.multiple ? "group" : "radiogroup"));
const pickedIndex = computed(() => props.items.findIndex(isPicked));
const chipAria = (item: ChipGroupItem, index: number) =>
  props.multiple
    ? { "aria-pressed": isPicked(item) }
    : {
        role: "radio",
        "aria-checked": isPicked(item),
        tabindex: radioTabindex(index, pickedIndex.value),
      };
</script>

<template>
  <div
    :class="chipGroup().root()"
    v-bind="atomMarker({ chipGroup: 'default' })"
    :role="groupRole"
    :aria-label="props.label"
    :aria-disabled="props.disabled || undefined"
    @keydown="moveRadio"
  >
    <UButton
      v-for="(item, index) in props.items"
      :key="item.value"
      color="neutral"
      variant="ghost"
      v-bind="chipAria(item, index)"
      :data-value="item.value"
      :disabled="props.disabled"
      :class="ui(item).chip()"
      @click="emit('pick', item.value)"
    >
      <UIcon
        v-if="props.multiple && isPicked(item)"
        :name="CHECK_ICON"
        class="size-3"
      />
      {{ item.label }}
      <span v-if="item.count !== undefined" :class="ui(item).count()">
        {{ item.count }}
      </span>
    </UButton>
  </div>
</template>
