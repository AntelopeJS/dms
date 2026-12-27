<script setup lang="ts">
import { computed, onBeforeUnmount, ref, type VNode, watch } from "vue";
import type {
  DrawerLayout,
  DrawerSide,
} from "../../composables/block-preview/useDrawerLayout";
import type { MockupShortcutId } from "../../utils/mockupShortcuts";
import MockupShortcutTip from "./MockupShortcutTip.vue";

/**
 * A side panel of the mockup editor. Its rail is one button that fills the
 * panel's whole height on the edge facing the canvas: the drawer's icon, its
 * short name written vertically and a caret, under a tooltip with the drawer's
 * shortcut. The rail stays whether the panel is open or folded, and a click on
 * it folds an open panel or opens a folded one, the focus staying on it. Open,
 * the panel draws its content beside the rail at the width of its layout, and
 * the edge between the rail and the canvas, outside the rail, resizes it by a
 * drag or by the arrows. The caret points toward the canvas while folded and
 * the way the panel folds while open.
 */
const props = defineProps<{
  side: DrawerSide;
  layout: DrawerLayout;
  /** What the open drawer is named. */
  label: string;
  /** What the rail's button is named, and its tooltip, while the drawer is folded. */
  openLabel: string;
  /** What the rail's button is named, and its tooltip, while the drawer is open. */
  closeLabel: string;
  /** The icon of the rail's tile. */
  icon: string;
  /** The name written vertically on the rail. */
  shortLabel: string;
  /** The shortcut shown in the rail's tooltip, when the drawer has one. */
  shortcut?: MockupShortcutId;
  /** What the resize edge is named. */
  resizeLabel: string;
}>();
defineSlots<{
  default: () => VNode[];
}>();

const WIDTH_STEP = 16;
const isDragging = ref(false);
let endDrag: (() => void) | undefined;
const collapsed = computed(() => props.layout.collapsed.value);
/** Toward the canvas while folded, the way the panel folds while open. */
const caret = computed(() =>
  (props.side === "left") === collapsed.value
    ? "i-ph-caret-right"
    : "i-ph-caret-left",
);
/** A drag or an arrow toward the canvas widens the drawer. */
const outward = computed(() => (props.side === "left" ? 1 : -1));

function capture(edge: HTMLElement, pointerId: number): void {
  try {
    edge.setPointerCapture(pointerId);
  } catch {
    return;
  }
}

function drag(event: PointerEvent): void {
  const edge = event.currentTarget;
  if (!(edge instanceof HTMLElement)) return;
  capture(edge, event.pointerId);
  isDragging.value = true;
  const { layout } = props;
  const start = { x: event.clientX, width: layout.width.value };
  const move = (next: PointerEvent) =>
    layout.resize(
      start.width + outward.value * (next.clientX - start.x),
      false,
    );
  const stop = () => {
    endDrag = undefined;
    isDragging.value = false;
    layout.resize(layout.width.value, true);
    edge.removeEventListener("pointermove", move);
    edge.removeEventListener("pointerup", stop);
    edge.removeEventListener("pointercancel", stop);
  };
  endDrag = stop;
  edge.addEventListener("pointermove", move);
  edge.addEventListener("pointerup", stop);
  edge.addEventListener("pointercancel", stop);
}

watch(collapsed, () => endDrag?.());
onBeforeUnmount(() => endDrag?.());

function nudge(event: KeyboardEvent): void {
  const toward = new Map([
    ["ArrowRight", 1],
    ["ArrowLeft", -1],
  ]).get(event.key);
  if (toward === undefined) return;
  event.preventDefault();
  props.layout.resize(
    props.layout.width.value + toward * outward.value * WIDTH_STEP,
    true,
  );
}
</script>

<template>
  <aside
    class="bg-default border-default relative flex shrink-0"
    :class="[
      side === 'left' ? 'border-e-thin flex-row-reverse' : 'border-s-thin',
      { 'min-h-0': !collapsed },
    ]"
    :aria-label="collapsed ? undefined : label"
    data-dms-chrome
    :data-dms-drawer="collapsed ? undefined : side"
    :data-dms-drawer-rail="collapsed ? side : undefined"
  >
    <div
      class="border-default flex w-10 shrink-0 flex-col"
      :class="
        collapsed ? '' : side === 'left' ? 'border-s-thin' : 'border-e-thin'
      "
    >
      <MockupShortcutTip
        :label="collapsed ? openLabel : closeLabel"
        :shortcut="shortcut"
      >
        <UButton
          color="neutral"
          variant="ghost"
          block
          class="text-muted hover:bg-elevated hover:text-highlighted focus-visible:outline-primary min-h-0 w-full flex-1 cursor-pointer flex-col items-center justify-start gap-2.5 rounded-none py-2.5 focus-visible:outline-2 focus-visible:-outline-offset-2"
          :aria-label="collapsed ? openLabel : closeLabel"
          :aria-expanded="!collapsed"
          :data-dms-mockup-panel-open="collapsed ? side : undefined"
          :data-dms-mockup-panel-close="collapsed ? undefined : side"
          data-dms-drawer-toggle
          @click="layout.toggle()"
        >
          <span
            class="bg-elevated text-default flex size-6.5 shrink-0 items-center justify-center rounded-md"
          >
            <UIcon :name="icon" class="size-4" />
          </span>
          <span
            class="text-xs font-semibold tracking-wide whitespace-nowrap [writing-mode:vertical-rl]"
            data-dms-drawer-rail-label
          >
            {{ shortLabel }}
          </span>
          <UIcon :name="caret" class="mt-auto size-4 shrink-0" />
        </UButton>
      </MockupShortcutTip>
    </div>
    <div
      v-if="!collapsed"
      class="relative flex min-h-0 shrink-0 flex-col"
      :style="{ width: `${layout.width.value}px` }"
      data-dms-drawer-body
    >
      <slot />
    </div>
    <div
      v-if="!collapsed"
      class="group/handle absolute inset-y-0 z-50 w-2 cursor-ew-resize touch-none outline-none select-none"
      :class="side === 'left' ? '-end-1' : '-start-1'"
      role="separator"
      aria-orientation="vertical"
      :aria-label="resizeLabel"
      :aria-valuenow="layout.width.value"
      :aria-valuemin="layout.bounds.min"
      :aria-valuemax="layout.bounds.max"
      tabindex="0"
      data-dms-drawer-resize
      @pointerdown="drag"
      @keydown="nudge"
    >
      <span
        aria-hidden="true"
        class="group-hover/handle:bg-primary group-focus-visible/handle:bg-primary absolute inset-y-0 start-1/2 w-0.5 -translate-x-1/2 transition-colors motion-reduce:transition-none"
        :class="{ 'bg-primary': isDragging }"
        data-dms-drawer-resize-line
      />
    </div>
  </aside>
</template>
