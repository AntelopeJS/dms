<script setup lang="ts">
import {
  computed,
  nextTick,
  onBeforeUnmount,
  onMounted,
  useTemplateRef,
  watch,
} from "vue";
import { isFieldKey } from "../../../components/flow-canvas/canvasKeys";
import { useCanvasInput } from "../../../components/flow-canvas/useCanvasInput";
import type { CanvasTool } from "../../../components/flow-canvas/useCanvasTool";
import { sharedCamera } from "../../composables/block-preview/mockupCanvasCameras";
import type { CanvasCamera } from "../../composables/block-preview/useCanvasCamera";
import { dotGridStyle } from "../../utils/dotGrid";
import {
  ARROW_PAN_FAST_PX,
  ARROW_PAN_PX,
  PAN_DIRECTIONS,
} from "../../utils/mockupOverview";

/**
 * The pannable, zoomable canvas the mockup editor's tabs draw on: the
 * viewport, a focusable region that clips, and the world its default slot
 * fills, which the camera moves with a transform. The camera is written onto
 * the elements it moves and onto nothing the template draws: the world's
 * transform, the dot grid behind it, and, when the zoom changed, `--dms-zoom`
 * and the custom properties `zoomProperties` derives from it, for the CSS that
 * keeps the world's pieces at their screen size. A pan costs these writes
 * alone. What floats over the canvas unscaled, such as a
 * minimap, goes in the `screen` slot.
 *
 * The shared input handler (`useCanvasInput`) reads the wheel, a pinch, a
 * middle-button drag and a Hand or Space drag; the keys are the viewer's
 * (`useMockupViewerShortcuts`), so it reads none. The arrow keys pan, once
 * `claimsKey` has refused them. The viewport takes the keyboard while the
 * canvas is open, unless `takesFocus` is off, and a drag in progress ends
 * when it closes. Attributes and listeners fall through to the viewport.
 */
const props = withDefaults(
  defineProps<{
    camera: CanvasCamera;
    tool: CanvasTool;
    /** Names the viewport for assistive technology. */
    label: string;
    /** Whether the canvas is on screen and takes input: it stays mounted while a tab, a page or a Focus view covers it. */
    isOpen: boolean;
    /** The custom properties besides `--dms-zoom` that follow the zoom, written with it. */
    zoomProperties?: (zoom: number) => Record<string, string>;
    /** Gives the owner the first refusal on a key: true when it took it, which the canvas then leaves alone. */
    claimsKey?: (event: KeyboardEvent) => boolean;
    /** Whether the canvas takes the keyboard when it mounts or shows; false when the view around it decides. */
    takesFocus?: boolean;
    /** The data attributes that mark the world and the pan overlay, which tests and journeys find them by. */
    marks?: { world?: string; pan?: string };
  }>(),
  { takesFocus: true, marks: undefined },
);
const marks = computed(() => ({
  world: props.marks?.world ?? "data-dms-canvas-world",
  pan: props.marks?.pan ?? "data-dms-canvas-pan",
}));

const viewport = useTemplateRef<HTMLElement>("viewport");
const world = useTemplateRef<HTMLElement>("world");
const input = useCanvasInput({
  target: viewport,
  camera: sharedCamera(props.camera),
  tool: props.tool,
  hasKeys: false,
});

let drawnZoom: number | undefined;

function drawCamera(): void {
  const element = world.value;
  const canvas = viewport.value;
  if (!element || !canvas) return;
  const { x, y, zoom } = props.camera.camera.value;
  element.style.transform = `translate(${x}px, ${y}px) scale(${zoom})`;
  Object.assign(canvas.style, dotGridStyle({ x, y, zoom }));
  if (zoom === drawnZoom) return;
  drawnZoom = zoom;
  element.style.setProperty("--dms-zoom", String(zoom));
  for (const [name, value] of Object.entries(
    props.zoomProperties?.(zoom) ?? {},
  )) {
    element.style.setProperty(name, value);
  }
}

function focus(): void {
  viewport.value?.focus({ preventScroll: true });
}

function onKeydown(event: KeyboardEvent): void {
  if (props.claimsKey?.(event)) return;
  const direction = PAN_DIRECTIONS.get(event.key);
  if (!direction || isFieldKey(event.target) || event.altKey) return;
  event.preventDefault();
  const distance = event.shiftKey ? ARROW_PAN_FAST_PX : ARROW_PAN_PX;
  props.camera.panBy(direction[0] * distance, direction[1] * distance);
}

watch(viewport, (element) => props.camera.attach(element), {
  immediate: true,
});
watch([() => props.camera.camera.value, viewport, world], drawCamera, {
  flush: "post",
  immediate: true,
});
watch(
  () => props.isOpen,
  async (isOpen) => {
    if (!isOpen) {
      input.cancel();
      return;
    }
    if (!props.takesFocus) return;
    await nextTick();
    focus();
  },
);
onMounted(() => {
  if (props.takesFocus) focus();
});
onBeforeUnmount(() => props.camera.attach(null));

defineExpose({
  /** The element that clips the canvas and takes its input. */
  viewport,
  /** The element the camera moves. */
  world,
  focus,
});
</script>

<template>
  <div
    ref="viewport"
    data-dms-canvas-viewport
    tabindex="0"
    role="region"
    class="bg-muted touch-none overflow-clip outline-none select-none"
    :aria-label="label"
    @keydown="onKeydown"
  >
    <div
      ref="world"
      class="dms-canvas-world absolute top-0 left-0 origin-top-left"
      v-bind="{ [marks.world]: '' }"
    >
      <slot />
    </div>
    <div
      v-if="isOpen && (tool.isHand.value || input.isPanning.value)"
      class="absolute inset-0 z-40"
      :class="input.isPanning.value ? 'cursor-grabbing' : 'cursor-grab'"
      v-bind="{ [marks.pan]: '' }"
    />
    <slot name="screen" />
  </div>
</template>

<style scoped>
.dms-canvas-world {
  --dms-line: calc(1px / var(--dms-zoom, 1));
}
</style>
