<script setup lang="ts">
import { ownValue } from "#dms-core/app/utils/own-value";
import { type ComponentPublicInstance, type Slot, computed, ref } from "vue";
import { tv } from "../../build/utils/tv";
import { atomTheme } from "../../build/atoms/themeOverride";
import { atomMarker } from "../../build/atoms/marker";
import { MONO_BADGE } from "../../build/atoms/badge";

interface SegItem {
  /** The visible text; empty for an icon-only segment. */
  label: string;
  /**
   * The segment's accessible name when the visible label does not say it
   * all: a short code ("24H" for "Last 24 hours") or an icon alone.
   */
  ariaLabel?: string;
  value: string | number;
  icon?: string;
  /** Small mono counter after the label. */
  count?: string | number;
  disabled?: boolean;
}

interface SegmentedSlots {
  /**
   * Before a segment's icon and label: a status dot or a flag. The segment's
   * accessible name is its `ariaLabel` or its label, so a slot that carries
   * meaning, such as a status, says it in the item's `ariaLabel` too.
   */
  leading?: (props: { item: SegItem; active: boolean }) => ReturnType<Slot>;
}

type SegmentedSize = "xs" | "sm" | "md" | "lg" | "xl";
type SegmentedVariant = "default" | "mono";

interface Props {
  items: SegItem[];
  ariaLabel?: string;
  size?: SegmentedSize;
  /** "mono" = short mono labels (7D / 30D / 90D), used by period selectors. */
  variant?: SegmentedVariant;
  disabled?: boolean;
  /** Stretch the track to its container, segments sharing the width. */
  block?: boolean;
  /**
   * What a track wider than its container does: `scroll` (default) slides
   * sideways inside its pill, `wrap` breaks the segments onto more lines
   * (a short list of long labels on a phone, a narrow settings column).
   */
  overflow?: "scroll" | "wrap";
}

const theme = tv({
  slots: {
    root: "ring-default max-w-full [scrollbar-width:none] items-center gap-0.5 overflow-x-auto rounded-lg bg-(--dms-bg-muted) p-0.75 ring ring-inset",
    item: "focus-visible:outline-primary inline-flex items-center gap-1.5 rounded-[calc(var(--radius-lg)-3px)] whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2",
    icon: "size-3.5",
    label:
      "inline-flex flex-col items-center after:invisible after:h-0 after:overflow-hidden after:font-semibold after:content-[attr(data-label)]",
    count: "text-3xs font-semibold",
  },
  variants: {
    size: {
      xs: { item: "px-1.75 text-xs" },
      sm: { item: "px-2.5 text-xs" },
      md: { item: "px-3 text-xs" },
      lg: { item: "px-3.5 text-md" },
      xl: { item: "px-4 text-sm" },
    },
    variant: {
      default: "",
      mono: { item: "font-label tracking-wide" },
    },
    overflow: {
      scroll: { item: "h-full" },
      wrap: { root: "h-auto flex-wrap" },
    },
    block: {
      true: { root: "flex w-full", item: "flex-1 shrink-0 justify-center" },
      false: { root: "inline-flex", item: "shrink-0" },
    },
    disabled: { true: { root: "opacity-50" } },
    active: {
      true: {
        item: "text-highlighted bg-(--dms-surface-card) font-semibold shadow-(--dms-control-shadow) ring ring-accented ring-inset hover:bg-(--dms-surface-card)",
        count: "text-primary bg-(--dms-accent-tint)",
      },
      false: {
        item: "text-muted hover:text-highlighted font-medium hover:bg-transparent",
        count: "text-dimmed bg-elevated",
      },
    },
    itemDisabled: { true: { item: "cursor-not-allowed opacity-40" } },
  },
  compoundVariants: [
    { overflow: "scroll", size: "xs", class: { root: "h-6" } },
    { overflow: "scroll", size: "sm", class: { root: "h-7" } },
    { overflow: "scroll", size: "md", class: { root: "h-8" } },
    { overflow: "scroll", size: "lg", class: { root: "h-9" } },
    { overflow: "scroll", size: "xl", class: { root: "h-10" } },
    { overflow: "wrap", size: "xs", class: { item: "h-5" } },
    { overflow: "wrap", size: "sm", class: { item: "h-6" } },
    { overflow: "wrap", size: "md", class: { item: "h-7" } },
    { overflow: "wrap", size: "lg", class: { item: "h-8" } },
    { overflow: "wrap", size: "xl", class: { item: "h-9" } },
    {
      variant: "mono",
      size: "xl",
      class: { item: "text-xs/(--text-sm--line-height)" },
    },
  ],
});

const props = withDefaults(defineProps<Props>(), {
  size: "sm",
  variant: "default",
  disabled: false,
  block: false,
  overflow: "scroll",
});

const segmentedControl = atomTheme("segmentedControl", theme);
const countBadge = atomTheme("badge", MONO_BADGE)({ variant: "chip" });
const ui = computed(() =>
  segmentedControl({
    size: props.size,
    variant: props.variant,
    overflow: props.overflow,
    block: props.block,
    disabled: props.disabled,
  }),
);

const model = defineModel<string | number>();
const emit = defineEmits<{
  /**
   * The user picked the segment already selected, with its value: the model
   * stays as it is, since a model emits no unchanged value.
   */
  reselect: [value: string | number];
}>();
defineSlots<SegmentedSlots>();

const itemRefs = ref<HTMLButtonElement[]>([]);

/** Keeps the segment's button, whether the ref is the element or the component rendering it. */
function itemRef(index: number) {
  return (el: Element | ComponentPublicInstance | null) => {
    const node: unknown = el instanceof Element ? el : el?.$el;
    if (node instanceof HTMLButtonElement) itemRefs.value[index] = node;
  };
}

function isDisabled(index: number): boolean {
  return props.disabled || !!props.items[index]?.disabled;
}

const focusIndex = computed(() => {
  const checked = props.items.findIndex((item) => item.value === model.value);
  if (checked !== -1 && !isDisabled(checked)) return checked;
  const firstEnabled = props.items.findIndex((_, index) => !isDisabled(index));
  return Math.max(firstEnabled, 0);
});

function select(index: number) {
  const item = props.items[index];
  if (!item || isDisabled(index)) return;
  if (model.value === item.value) emit("reselect", item.value);
  model.value = item.value;
  itemRefs.value[index]?.focus();
}

type StepFn = (index: number, last: number) => number;

const NEXT: StepFn = (index, last) => (index === last ? 0 : index + 1);
const PREVIOUS: StepFn = (index, last) => (index === 0 ? last : index - 1);

/** Where a key lands first, and which way it walks past disabled segments. */
interface KeyMove {
  target: StepFn;
  direction: StepFn;
}

const KEY_MOVES: Record<KeyboardEvent["key"], KeyMove> = {
  ArrowRight: { target: NEXT, direction: NEXT },
  ArrowDown: { target: NEXT, direction: NEXT },
  ArrowLeft: { target: PREVIOUS, direction: PREVIOUS },
  ArrowUp: { target: PREVIOUS, direction: PREVIOUS },
  Home: { target: () => 0, direction: NEXT },
  End: { target: (_index, last) => last, direction: PREVIOUS },
};

function firstEnabledFrom(start: number, direction: StepFn): number {
  const last = props.items.length - 1;
  let index = start;
  for (let tries = 0; tries < props.items.length; tries++) {
    if (!isDisabled(index)) return index;
    index = direction(index, last);
  }
  return start;
}

function onKeydown(event: KeyboardEvent, index: number) {
  const move = ownValue(KEY_MOVES, event.key);
  if (!move) return;
  event.preventDefault();
  const target = move.target(index, props.items.length - 1);
  select(firstEnabledFrom(target, move.direction));
}

function itemAriaLabel(item: SegItem): string {
  return item.ariaLabel || item.label || String(item.value);
}

function itemUi(item: SegItem, index: number) {
  return segmentedControl({
    size: props.size,
    variant: props.variant,
    overflow: props.overflow,
    block: props.block,
    active: model.value === item.value,
    itemDisabled: isDisabled(index),
  });
}
</script>

<template>
  <div
    role="radiogroup"
    :aria-label="ariaLabel"
    :aria-disabled="disabled || undefined"
    :class="ui.root()"
    v-bind="atomMarker({ segmentedControl: variant })"
  >
    <UButton
      v-for="(item, index) in items"
      :key="item.value"
      :ref="itemRef(index)"
      color="neutral"
      variant="ghost"
      role="radio"
      :aria-checked="model === item.value"
      :aria-label="itemAriaLabel(item)"
      :disabled="isDisabled(index)"
      :tabindex="index === focusIndex ? 0 : -1"
      :class="itemUi(item, index).item()"
      @click="select(index)"
      @keydown="onKeydown($event, index)"
    >
      <slot name="leading" :item="item" :active="model === item.value" />
      <UIcon
        v-if="item.icon"
        :name="item.icon"
        :class="ui.icon()"
        :aria-hidden="true"
      />
      <span v-if="item.label" :class="ui.label()" :data-label="item.label">
        {{ item.label }}
      </span>
      <span
        v-if="item.count !== undefined"
        :class="countBadge.base({ class: itemUi(item, index).count() })"
        v-bind="atomMarker({ badge: 'chip' })"
      >
        {{ item.count }}
      </span>
    </UButton>
  </div>
</template>
