<script setup lang="ts">
import type { MockupLayerDrop } from "../../utils/mockupDrop";
import type { MockupOutlineRow } from "../../utils/mockupOutline";
import { parseNodePointer } from "../../utils/mockupSpec";

const props = defineProps<{
  rows: readonly MockupOutlineRow[];
  selection: string | undefined;
  /** The node being dragged, when one is. */
  dragging: string | undefined;
  /** Where the dragged node would land now, and the row that shows it. */
  drop: MockupLayerDrop | undefined;
}>();
const emit = defineEmits<{
  select: [pointer: string];
  dragStart: [pointer: string];
  /** The pointer is over the row `pointer`, `fraction` of the way down it. */
  dragOver: [pointer: string, fraction: number];
  dragLeave: [];
  drop: [];
  dragEnd: [];
}>();

const INDENT_REM = 0.75;
const BASE_REM = 0.5;
const DEFAULT_ICON = "i-ph-square";

const { t } = useI18n();

function indent(depth: number): string {
  return `${BASE_REM + depth * INDENT_REM}rem`;
}

function landingDepth(drop: MockupLayerDrop): number {
  return drop.parent === null
    ? 0
    : (parseNodePointer(drop.parent)?.steps.length ?? 0);
}

function zoneOf(row: MockupOutlineRow): string | undefined {
  return props.drop?.over === row.pointer ? props.drop.zone : undefined;
}

function onDragStart(event: DragEvent, row: MockupOutlineRow): void {
  event.dataTransfer?.setData("text/plain", row.label);
  if (event.dataTransfer) event.dataTransfer.effectAllowed = "move";
  emit("dragStart", row.pointer);
}

function onDragOver(event: DragEvent, row: MockupOutlineRow): void {
  const target = event.currentTarget;
  if (props.dragging === undefined || !(target instanceof HTMLElement)) return;
  const { top, height } = target.getBoundingClientRect();
  const fraction = height > 0 ? (event.clientY - top) / height : 0.5;
  emit("dragOver", row.pointer, Math.min(1, Math.max(0, fraction)));
  event.preventDefault();
  if (event.dataTransfer) {
    event.dataTransfer.dropEffect =
      props.drop?.over === row.pointer ? "move" : "none";
  }
}

function onDragLeave(event: DragEvent): void {
  const { currentTarget, relatedTarget } = event;
  const isInside =
    currentTarget instanceof Node &&
    relatedTarget instanceof Node &&
    currentTarget.contains(relatedTarget);
  if (!isInside) emit("dragLeave");
}
</script>

<template>
  <p v-if="!rows.length" class="text-muted text-xs">
    {{ t("dms.mockup.layers_empty") }}
  </p>
  <ul
    v-else
    class="space-y-0.5"
    data-dms-mockup-layers
    @dragleave="onDragLeave"
  >
    <li v-for="row in rows" :key="row.pointer" class="relative">
      <button
        type="button"
        class="hover:bg-elevated flex w-full items-center gap-1.5 rounded-md py-1 pe-2 text-start text-sm"
        :class="[
          row.pointer === selection
            ? 'bg-elevated text-highlighted'
            : 'text-default',
          zoneOf(row) === 'inside' &&
            'bg-primary/10 ring-primary ring-2 ring-inset',
          row.pointer === dragging && 'opacity-50',
        ]"
        :style="{ paddingInlineStart: indent(row.depth) }"
        :aria-current="row.pointer === selection || undefined"
        :draggable="!row.heldBy"
        :data-dms-mockup-layer="row.pointer"
        :data-dms-mockup-layer-drop="zoneOf(row)"
        @click="emit('select', row.pointer)"
        @dragstart="onDragStart($event, row)"
        @dragover="onDragOver($event, row)"
        @drop.prevent="emit('drop')"
        @dragend="emit('dragEnd')"
      >
        <UIcon
          :name="row.icon ?? DEFAULT_ICON"
          class="text-muted size-3.5 shrink-0"
        />
        <span class="truncate">{{ row.label }}</span>
        <span
          v-if="row.heldBy"
          class="text-dimmed ms-auto flex shrink-0 items-center gap-1 text-[11px]"
          :title="t('dms.mockup.locked_by', { name: row.heldBy })"
          data-dms-mockup-layer-holder
        >
          <UIcon name="i-ph-lock-simple" class="size-3" />
          {{ row.heldBy }}
        </span>
      </button>
      <span
        v-if="drop && (zoneOf(row) === 'before' || zoneOf(row) === 'after')"
        class="bg-primary pointer-events-none absolute end-0 h-0.5 rounded-full"
        :class="zoneOf(row) === 'before' ? 'top-0' : 'bottom-0'"
        :style="{ insetInlineStart: indent(landingDepth(drop)) }"
        data-dms-mockup-layer-line
      />
    </li>
  </ul>
</template>
