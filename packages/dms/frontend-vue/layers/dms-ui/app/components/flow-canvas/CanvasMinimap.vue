<script setup lang="ts">
import { computed, shallowRef, useTemplateRef } from "vue";
import type { CanvasCamera, CanvasView, ViewportSize } from "./canvasCamera";
import {
  MINIMAP_SIZE,
  minimapLayout,
  minimapToWorld,
  panToCenter,
  type MinimapFrame,
} from "./canvasMinimap";

/**
 * The minimap of a canvas whose engine has none of its own, drawn in a corner
 * the owner places it in: one rectangle for each frame of the canvas's world,
 * and the rectangle of what the canvas shows now. A click or a drag on it
 * brings the canvas's middle to the point under the pointer. It is not the
 * canvas: it is marked so a wheel, a drag or a pinch over it moves nothing.
 */
const props = withDefaults(
  defineProps<{
    frames: readonly MinimapFrame[];
    /** Where the canvas looks from. */
    view: CanvasView;
    /** The size of the canvas's viewport. */
    viewport: ViewportSize;
    /** The camera a click or a drag pans. */
    camera: Pick<CanvasCamera, "panBy">;
    /** The size of the minimap, in CSS pixels. */
    size?: ViewportSize;
  }>(),
  { size: () => MINIMAP_SIZE },
);

const { t } = useI18n();
const surface = useTemplateRef<SVGSVGElement>("surface");
const dragging = shallowRef<number>();
/** The view a drag began from, which the minimap keeps its extent for until the pointer is up. */
const dragStart = shallowRef<CanvasView>();

const layout = computed(() =>
  minimapLayout(
    props.frames,
    props.view,
    props.viewport,
    props.size,
    dragStart.value,
  ),
);

function centerOn(event: PointerEvent): void {
  const box = surface.value?.getBoundingClientRect();
  const at = {
    x: event.clientX - (box?.left ?? 0),
    y: event.clientY - (box?.top ?? 0),
  };
  const move = panToCenter(
    props.view,
    props.viewport,
    minimapToWorld(layout.value, at),
  );
  props.camera.panBy(move.x, move.y);
}

function onPointerDown(event: PointerEvent): void {
  if (event.button !== 0) return;
  event.preventDefault();
  surface.value?.setPointerCapture?.(event.pointerId);
  dragging.value = event.pointerId;
  dragStart.value = props.view;
  centerOn(event);
}

function onPointerMove(event: PointerEvent): void {
  if (dragging.value === event.pointerId) centerOn(event);
}

function onPointerEnd(event: PointerEvent): void {
  if (dragging.value !== event.pointerId) return;
  dragging.value = undefined;
  dragStart.value = undefined;
}
</script>

<template>
  <div
    class="dms-canvas-minimap dms-canvas-corner dms-canvas-minimap-chrome border-default bg-default border-thin overflow-hidden rounded-lg shadow-md"
    :style="{ width: `${size.width}px`, height: `${size.height}px` }"
    data-dms-canvas-minimap
    data-dms-canvas-chrome
  >
    <svg
      ref="surface"
      class="size-full cursor-pointer touch-none"
      role="img"
      :aria-label="t('dms.flow_canvas.minimap')"
      :width="size.width"
      :height="size.height"
      @pointerdown="onPointerDown"
      @pointermove="onPointerMove"
      @pointerup="onPointerEnd"
      @pointercancel="onPointerEnd"
    >
      <rect
        v-for="frame in layout.frames"
        :key="frame.id"
        class="dms-canvas-minimap__frame"
        :x="frame.rect.x"
        :y="frame.rect.y"
        :width="frame.rect.width"
        :height="frame.rect.height"
        :data-dms-canvas-minimap-frame="frame.id"
      />
      <rect
        class="dms-canvas-minimap__view"
        :x="layout.view.x"
        :y="layout.view.y"
        :width="layout.view.width"
        :height="layout.view.height"
        data-dms-canvas-minimap-view
      />
    </svg>
  </div>
</template>

<style scoped>
.dms-canvas-minimap__frame {
  fill: var(--ui-bg-accented);
}

.dms-canvas-minimap__view {
  fill: color-mix(in srgb, var(--ui-primary) 12%, transparent);
  stroke: var(--ui-primary);
  stroke-width: 1.5;
}
</style>

<style>
@import "./canvasChrome.css";
</style>
