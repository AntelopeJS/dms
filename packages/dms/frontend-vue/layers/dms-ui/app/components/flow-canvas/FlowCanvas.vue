<script setup lang="ts">
import { Background } from "@vue-flow/background";
import {
  type Edge,
  type GraphEdge,
  type GraphNode,
  type Node,
  Panel,
  PanelPosition,
  useVueFlow,
  VueFlow,
} from "@vue-flow/core";
import type { Component } from "vue";
import { computed, ref, useAttrs, useId, useSlots, watch } from "vue";
import { isBoolean, isNumber, isString } from "#dms-core/app/utils/type-check";
import FlowMinimap from "../../build/components/flow-canvas/FlowMinimap.vue";
import { DOT_GRID, dotGridColor, dotGridTile } from "../../build/utils/dotGrid";
import { cssLength } from "../../build/utils/renderSafety";
import { CANVAS_ZOOM } from "./canvasCamera";
import { isControlKey, isFieldKey } from "./canvasKeys";
import { MINIMAP_SIZE } from "./canvasMinimap";
import { useCanvasInput } from "./useCanvasInput";
import {
  type CanvasTool,
  type CanvasToolName,
  useCanvasTool,
} from "./useCanvasTool";
import { useVueFlowCamera } from "./useVueFlowCamera";

const MIDDLE_AND_RIGHT_BUTTONS = [1, 2];
const MINIMAP_BORDER_PX = 1;
const ZOOM_RESET_LEVEL = 1;
const DEFAULT_DELETE_KEYS: readonly string[] = ["Delete", "Backspace"];

/** The slots Vue Flow never receives: the default one is placed by the template, `toolbar` belongs to the toolbar. */
const UNFORWARDED_SLOTS = new Set(["default", "toolbar"]);

const PANEL_POSITIONS: readonly PanelPosition[] = [
  PanelPosition.TopLeft,
  PanelPosition.TopCenter,
  PanelPosition.TopRight,
  PanelPosition.BottomLeft,
  PanelPosition.BottomCenter,
  PanelPosition.BottomRight,
];

type GridVariant = "dots" | "lines";
type DeleteKeyCode = string | string[] | null;

/** A node handed to VueFlow, which may open selected. */
type FlowNode = Node & Partial<Pick<GraphNode, "selected">>;

/** An edge handed to VueFlow, which may open selected. */
type FlowEdge = Edge & Partial<Pick<GraphEdge, "selected">>;

interface DeleteAffordance {
  id: string;
  x: number;
  y: number;
}

/**
 * The flow canvas every DMS graph view draws: Vue Flow with the DMS skin and
 * the one chrome every DMS canvas shares. The shared input handler is the only
 * one to read the wheel: two fingers or a wheel pan, a pinch or Ctrl/⌘ and a
 * wheel zoom around the pointer, and the browser's own page never zooms or
 * scrolls under the canvas. V and H pick the Select and Hand tools, Space
 * holds the Hand, Shift+1 fits, Shift+0 zooms to 100%, and ⌘Z and ⌘⇧Z emit
 * `undo` and `redo` when `canUndo` or `canRedo` is given. Select does not pan
 * on a left drag, the middle and the right button do; Hand and Space pan on a
 * left drag and nodes do not move. The tool is the canvas's own unless a
 * `tool` is given, which other canvases share. Vue Flow's own wheel, pinch,
 * double-click zoom and Space pan are off unless the consumer passes them as
 * attributes, and its zoom bounds default to the shared ones.
 *
 * Slots: `top-left`, `top-center`, `top-right`, `bottom-left` and
 * `bottom-right` are Vue Flow panels. `bottom-center` is one too, while
 * `controls` is off: with it on, the toolbar takes that place, and the
 * `toolbar` slot adds the view's own controls to it. Every other slot is Vue
 * Flow's (`node-<type>`, `edge-<type>`, the default one). With the Select
 * tool, a `pan-on-drag` the consumer passes decides which buttons pan.
 */
interface Props {
  /** Flow nodes (forwarded to VueFlow; kept in sync by its store). */
  nodes?: FlowNode[];
  /** Flow edges. */
  edges?: FlowEdge[];
  /** Map of `type` → node renderer component (consumer-owned, business). */
  nodeTypes?: Record<string, Component>;
  /** Map of `type` → edge renderer component (consumer-owned). */
  edgeTypes?: Record<string, Component>;
  /** Background pattern, or `false` to hide it. */
  grid?: GridVariant | false;
  /** Gap between background dots/lines (px). */
  gridGap?: number;
  /** Background dot/line size (px). */
  gridSize?: number;
  /** Background pattern color. */
  gridColor?: string;
  /** Show the shared toolbar, bottom centre: tools, zoom and fit. */
  controls?: boolean;
  /** Show the minimap, bottom right. */
  minimap?: boolean;
  /** The tool the canvas reads, shared with other canvases; its own when none is given. It is fixed for the canvas's life. */
  tool?: CanvasTool;
  /** Whether there is something to undo. Undo and redo show in the toolbar only when this or `canRedo` is given. */
  canUndo?: boolean;
  /** Whether there is something to redo. */
  canRedo?: boolean;
  /** Fit all nodes into view on first render. */
  fitViewOnInit?: boolean;
  /**
   * Frames the graph in place of the store's fit, for the toolbar's Fit button
   * and Shift+1, when the owner keeps part of the canvas clear (an inspector
   * over its right edge).
   */
  fit?: () => void;
  /** Height of the canvas container (CSS length). */
  height?: string;
  /**
   * Surface a themed delete badge on selected nodes and route Delete/Backspace
   * through the `delete-nodes` event. The consumer stays in charge of the
   * actual removal. Off by default.
   */
  deletableNodes?: boolean;
  /**
   * Key(s) that trigger `delete-nodes` while `deletableNodes` is on. Pass
   * `null` to disable the keyboard path (badge only). Defaults to
   * Delete + Backspace.
   */
  deleteKeyCode?: DeleteKeyCode;
  /**
   * Draw the delete badge on selected nodes while `deletableNodes` is on.
   * `false` leaves the keyboard path alone. Defaults to `true`.
   */
  deleteBadge?: boolean;
}

const CANVAS_HEIGHT = "100%";

/** Undeclared VueFlow props and events pass through `$attrs`. */
const props = withDefaults(defineProps<Props>(), {
  nodes: () => [],
  edges: () => [],
  nodeTypes: undefined,
  edgeTypes: undefined,
  grid: "dots",
  gridGap: DOT_GRID.gap,
  gridSize: DOT_GRID.size,
  gridColor: DOT_GRID.color,
  controls: true,
  minimap: true,
  tool: undefined,
  canUndo: undefined,
  canRedo: undefined,
  fitViewOnInit: true,
  fit: undefined,
  height: CANVAS_HEIGHT,
  deletableNodes: false,
  deleteKeyCode: undefined,
  deleteBadge: true,
});

const emit = defineEmits<{
  /** Deletion intent only. The consumer removes nodes and edges. */
  "delete-nodes": [ids: string[]];
  /** The toolbar's undo or ⌘Z, while `canUndo` is true. */
  undo: [];
  /** The toolbar's redo or ⌘⇧Z, while `canRedo` is true. */
  redo: [];
}>();

defineOptions({ inheritAttrs: false });

const flowId = useId();
const flow = useVueFlow(flowId);

const slots = useSlots();
const attrs = useAttrs();
const root = ref<HTMLElement>();
const canvasTool = props.tool ?? useCanvasTool();
const camera = useVueFlowCamera(flow, { fit: () => props.fit });

const undoKey = computed(() =>
  props.canUndo === undefined
    ? undefined
    : () => {
        if (props.canUndo) emit("undo");
      },
);
const redoKey = computed(() =>
  props.canRedo === undefined
    ? undefined
    : () => {
        if (props.canRedo) emit("redo");
      },
);

useCanvasInput({
  target: root,
  camera,
  tool: canvasTool,
  pansItself: true,
  onUndo: undoKey,
  onRedo: redoKey,
});

/** Vue Flow's pane is not focusable, so a press on the canvas focuses its root, where the keys are read. */
function focusRoot(event: PointerEvent): void {
  if (isFieldKey(event.target) || isControlKey(event.target)) return;
  root.value?.focus({ preventScroll: true });
}

function chooseTool(next: CanvasToolName | undefined): void {
  if (next !== undefined) canvasTool.choose(next);
}

/** The grid's layers at the viewport's zoom, in the world units `<Background>` multiplies by the zoom. Lines draw the first layer alone: every layer's tile draws a whole row and column of lines, which the extra dots' layers would draw again. */
const backgrounds = computed(() => {
  const { zoom } = flow.viewport.value;
  const { radius, layers } = dotGridTile(zoom, props.gridGap, props.gridSize);
  return (props.grid === "lines" ? layers.slice(0, 1) : layers).map(
    (layer) => ({
      gap: layer.step / zoom,
      size: (2 * radius) / zoom,
      offset: [layer.shiftX / zoom, layer.shiftY / zoom] satisfies [
        number,
        number,
      ],
      color: dotGridColor(layer.opacity, props.gridColor),
    }),
  );
});

const hasFixedNodes = computed(
  () => attrs.nodesDraggable === false || attrs["nodes-draggable"] === false,
);
const consumerPanOnDrag = computed(() => {
  const given = attrs.panOnDrag ?? attrs["pan-on-drag"];
  if (isBoolean(given)) return given;
  return Array.isArray(given) && given.every(isNumber) ? given : undefined;
});
const panOnDrag = computed(() =>
  canvasTool.isHand.value
    ? true
    : (consumerPanOnDrag.value ?? MIDDLE_AND_RIGHT_BUTTONS),
);
const nodesDraggable = computed(
  () => !canvasTool.isHand.value && !hasFixedNodes.value,
);

/** Whether a drag has panned the canvas since its press: a press alone still reaches what it is on. */
const hasPanned = ref(false);
flow.onMove(() => {
  hasPanned.value = flow.paneDragging.value;
});
watch(flow.paneDragging, () => {
  hasPanned.value = false;
});

const isPanelSlot = (name: string): name is PanelPosition => {
  const positions: readonly string[] = PANEL_POSITIONS;
  return positions.includes(name);
};

const activePanelPositions = computed(() =>
  PANEL_POSITIONS.filter(
    (position) =>
      slots[position] &&
      (position !== PanelPosition.BottomCenter || !props.controls),
  ),
);

const forwardedSlotNames = computed(() =>
  Object.keys(slots).filter(
    (name) => !UNFORWARDED_SLOTS.has(name) && !isPanelSlot(name),
  ),
);

const deleteKeys = computed<Set<string>>(() => {
  if (!props.deletableNodes) return new Set();
  const code =
    props.deleteKeyCode === undefined
      ? DEFAULT_DELETE_KEYS
      : props.deleteKeyCode;
  if (code === null) return new Set();
  return new Set(isString(code) ? [code] : code);
});

const resolvedDeleteKeyCode = computed<DeleteKeyCode | undefined>(() =>
  props.deletableNodes ? null : undefined,
);

const deleteAffordances = computed<DeleteAffordance[]>(() => {
  if (!props.deletableNodes || !props.deleteBadge) return [];
  const {
    x: panX,
    y: panY,
    zoom,
  } = flow.viewport.value ?? {
    x: 0,
    y: 0,
    zoom: ZOOM_RESET_LEVEL,
  };
  return flow.getSelectedNodes.value.map((node) => ({
    id: node.id,
    x: (node.computedPosition.x + (node.dimensions?.width ?? 0)) * zoom + panX,
    y: node.computedPosition.y * zoom + panY,
  }));
});

function emitDelete(ids: string[]) {
  if (ids.length) emit("delete-nodes", ids);
}

function deleteSelection() {
  emitDelete(flow.getSelectedNodes.value.map((node) => node.id));
}

function onKeydown(event: KeyboardEvent) {
  if (!deleteKeys.value.has(event.key)) return;
  if (isFieldKey(event.target)) return;
  if (!flow.getSelectedNodes.value.length) return;
  event.preventDefault();
  deleteSelection();
}

defineExpose(flow);
</script>

<template>
  <div
    ref="root"
    class="dms-flow-canvas dms-canvas-container"
    :class="{ 'dms-flow-canvas--panned': hasPanned }"
    tabindex="-1"
    :style="{ height: cssLength(height) ?? CANVAS_HEIGHT }"
    @keydown="onKeydown"
    @pointerdown="focusRoot"
  >
    <VueFlow
      :id="flowId"
      :nodes="nodes"
      :edges="edges"
      :node-types="nodeTypes"
      :edge-types="edgeTypes"
      :fit-view-on-init="fitViewOnInit"
      :min-zoom="CANVAS_ZOOM.min"
      :max-zoom="CANVAS_ZOOM.max"
      :zoom-on-scroll="false"
      :zoom-on-pinch="false"
      :pan-on-scroll="false"
      :zoom-on-double-click="false"
      :pan-activation-key-code="null"
      v-bind="$attrs"
      :pan-on-drag="panOnDrag"
      :nodes-draggable="nodesDraggable"
      :delete-key-code="resolvedDeleteKeyCode"
    >
      <template
        v-for="name in forwardedSlotNames"
        :key="name"
        #[name]="slotProps"
      >
        <slot :name="name" v-bind="slotProps ?? {}" />
      </template>

      <template v-if="grid">
        <Background
          v-for="(layer, index) in backgrounds"
          :id="`dms-grid-${index}`"
          :key="index"
          :variant="grid"
          :gap="layer.gap"
          :size="layer.size"
          :offset="layer.offset"
          :color="layer.color"
        />
      </template>

      <Panel v-if="controls" :position="PanelPosition.BottomCenter">
        <DmsCanvasToolbar
          :camera="camera"
          :tool="canvasTool.tool.value"
          :is-hand="canvasTool.isHand.value"
          :can-undo="canUndo"
          :can-redo="canRedo"
          @update:tool="chooseTool"
          @undo="emit('undo')"
          @redo="emit('redo')"
        >
          <template v-if="slots.toolbar" #default>
            <slot name="toolbar" />
          </template>
        </DmsCanvasToolbar>
      </Panel>

      <FlowMinimap
        v-if="minimap"
        :width="MINIMAP_SIZE.width - MINIMAP_BORDER_PX * 2"
        :height="MINIMAP_SIZE.height - MINIMAP_BORDER_PX * 2"
        data-dms-canvas-chrome
      />

      <Panel
        v-for="position in activePanelPositions"
        :key="position"
        :position="position"
      >
        <slot :name="position" />
      </Panel>

      <slot />
    </VueFlow>

    <div
      v-if="deletableNodes && deleteBadge"
      class="dms-flow-canvas__delete-layer"
    >
      <UButton
        v-for="affordance in deleteAffordances"
        :key="affordance.id"
        color="neutral"
        variant="ghost"
        class="dms-flow-canvas__delete-button"
        :style="{ left: `${affordance.x}px`, top: `${affordance.y}px` }"
        :title="$t('dms.flow_canvas.delete_node')"
        :aria-label="$t('dms.flow_canvas.delete_node')"
        @click.stop="emitDelete([affordance.id])"
      >
        <svg
          viewBox="0 0 24 24"
          width="13"
          height="13"
          fill="none"
          stroke="currentColor"
          stroke-width="2"
          stroke-linecap="round"
          stroke-linejoin="round"
          aria-hidden="true"
        >
          <path d="M3 6h18" />
          <path d="M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2" />
          <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
          <line x1="10" y1="11" x2="10" y2="17" />
          <line x1="14" y1="11" x2="14" y2="17" />
        </svg>
      </UButton>
    </div>
  </div>
</template>

<style>
@import "@vue-flow/core/dist/style.css";
@import "@vue-flow/core/dist/theme-default.css";
@import "./canvasChrome.css";

.dms-flow-canvas {
  position: relative;
  width: 100%;
  height: 100%;
  outline: none;
}

.dms-flow-canvas .vue-flow {
  background-color: var(--ui-bg-muted);
  font-family: inherit;
}

/* Custom node renderers own their own surface; neutralize the default theme
   frame so it never bleeds through. */
.dms-flow-canvas .vue-flow__node {
  font-family: inherit;
  color: inherit;
}

/* Selected nodes get the DMS accent ring instead of the default theme's dark
   halo (which only targets the built-in node types), keeping node and edge
   selection states visually consistent. */
.dms-flow-canvas .vue-flow__node.selected {
  outline: 1.5px solid var(--ui-color-primary-500);
}

/* Handles: primary accent, ringed with the card surface for contrast. A margin
   of half their size centers them on the node's border in place of Vue Flow's
   transform, which the browser composes again for each handle in every frame. */
.dms-flow-canvas .vue-flow__handle {
  width: calc(var(--spacing) * 2.25);
  height: calc(var(--spacing) * 2.25);
  margin: calc(var(--spacing) * -1.125);
  transform: none;
  background: var(--ui-color-primary-500);
  border: var(--border-width-thick) solid var(--dms-surface-cover);
  border-radius: var(--radius-pill);
}

.dms-flow-canvas .vue-flow__handle:hover {
  background: var(--ui-color-primary-400);
}

/* Edges: hairline by default, primary accent on selection / animation. */
.dms-flow-canvas .vue-flow__edge-path {
  stroke: var(--ui-border-accented);
  stroke-width: 1.5;
}

.dms-flow-canvas .vue-flow__edge.animated .vue-flow__edge-path {
  stroke: var(--ui-color-primary-500);
}

/* The marching dashes redraw the whole graph in every frame, so they hold
   still while a drag moves the canvas or a node. */
.dms-flow-canvas:is(.dms-flow-canvas--panned, :has(.vue-flow__node.dragging))
  .vue-flow__edge.animated
  .vue-flow__edge-path {
  animation-play-state: paused;
}

.dms-flow-canvas .vue-flow__edge.selected .vue-flow__edge-path,
.dms-flow-canvas .vue-flow__edge:focus .vue-flow__edge-path,
.dms-flow-canvas .vue-flow__edge:focus-visible .vue-flow__edge-path {
  stroke: var(--ui-color-primary-500);
  stroke-width: 2;
}

.dms-flow-canvas .vue-flow__connection-path {
  stroke: var(--ui-color-primary-500);
  stroke-width: 2;
}

.dms-flow-canvas .vue-flow__minimap {
  cursor: grab;
  background: var(--dms-surface-cover);
  border: var(--dms-card-border-width) solid var(--ui-border);
  border-radius: var(--dms-radius-card);
  box-shadow: var(--shadow-md);
  overflow: hidden;
}

.dms-flow-canvas .vue-flow__minimap-node {
  fill: var(--ui-bg-accented);
  stroke: none;
}

.dms-flow-canvas .vue-flow__minimap-mask {
  fill: var(--ui-bg-muted);
  fill-opacity: 0.7;
  stroke: var(--ui-primary);
  stroke-width: 1.5;
}

/* The toolbar spans the canvas and wraps inside it; the corner panels and the
   minimap lift above it where they would reach under it (canvasChrome.css). */
.dms-flow-canvas .vue-flow__panel.bottom.center {
  right: calc(var(--spacing) * 4);
  left: calc(var(--spacing) * 4);
  display: flex;
  justify-content: center;
  margin: 0 0 calc(var(--spacing) * 4);
  transform: none;
  pointer-events: none;
}

.dms-flow-canvas .vue-flow__panel.bottom.center > * {
  pointer-events: auto;
}

/* Panels (toolbar/inspector slots) inherit the app typography. */
.dms-flow-canvas .vue-flow__panel {
  margin: calc(var(--spacing) * 4);
}

.dms-flow-canvas .vue-flow__panel.center {
  margin-inline: 0;
}

/* Over the graph while a drag moves the canvas or a node, so the browser finds
   this under the pointer at every step and not one node among thousands. */
.dms-flow-canvas:is(
    .dms-flow-canvas--panned,
    :has(.vue-flow__node.dragging)
  )::after {
  content: "";
  position: absolute;
  inset: 0;
  z-index: 6;
  cursor: grabbing;
}

/* Delete affordance: a screen-space overlay (pointer-events pass through so
   pan/zoom keep working) holding one badge per selected node. */
.dms-flow-canvas__delete-layer {
  position: absolute;
  inset: 0;
  pointer-events: none;
  z-index: 5;
}

.dms-flow-canvas__delete-button {
  position: absolute;
  display: flex;
  align-items: center;
  justify-content: center;
  width: calc(var(--spacing) * 5.5);
  height: calc(var(--spacing) * 5.5);
  padding: 0;
  transform: translate(-50%, -50%);
  border: var(--border-width-thin) solid var(--ui-border);
  border-radius: var(--radius-pill);
  background: var(--dms-surface-cover);
  color: var(--ui-text-muted);
  box-shadow: var(--shadow-md);
  cursor: pointer;
  pointer-events: auto;
  transition:
    color var(--dur-fast, 150ms) ease,
    border-color var(--dur-fast, 150ms) ease,
    background-color var(--dur-fast, 150ms) ease;
}

.dms-flow-canvas__delete-button:hover {
  border-color: var(--ui-error);
  background: var(--ui-bg-elevated);
  color: var(--ui-error);
}

.dms-flow-canvas__delete-button:focus-visible {
  outline: 2px solid var(--ui-color-primary-500);
  outline-offset: 1px;
}
</style>
