<script setup lang="ts">
import { Panel, PanelPosition, useVueFlow } from "@vue-flow/core";
import { useEventListener } from "@vueuse/core";
import { computed } from "vue";
import FlowMinimapNode from "./FlowMinimapNode.vue";

const props = defineProps<{
  width: number;
  height: number;
}>();

const PADDING_PX = 5;
const { t } = useI18n();

const {
  id,
  d3Selection,
  d3Zoom,
  dimensions,
  emits,
  findNode,
  getNodesInitialized,
  viewport,
} = useVueFlow();

const nodesBox = computed(() => {
  const box = {
    left: Infinity,
    top: Infinity,
    right: -Infinity,
    bottom: -Infinity,
  };
  for (const node of getNodesInitialized.value) {
    if (node.hidden) continue;
    const { x, y } = node.computedPosition;
    const { width, height } = node.dimensions;
    box.left = Math.min(box.left, x);
    box.top = Math.min(box.top, y);
    box.right = Math.max(box.right, x + width);
    box.bottom = Math.max(box.bottom, y + height);
  }
  return box;
});

const shown = computed(() => {
  const { x, y, zoom } = viewport.value;
  return {
    x: -x / zoom,
    y: -y / zoom,
    width: dimensions.value.width / zoom,
    height: dimensions.value.height / zoom,
  };
});

const drawn = computed(() => {
  const { x, y, width, height } = shown.value;
  const left = Math.min(nodesBox.value.left, x);
  const top = Math.min(nodesBox.value.top, y);
  const across = Math.max(nodesBox.value.right, x + width) - left;
  const down = Math.max(nodesBox.value.bottom, y + height) - top;
  const scale = Math.max(across / props.width, down / props.height);
  const padding = PADDING_PX * scale;
  return {
    scale,
    padding,
    x: left - (props.width * scale - across) / 2 - padding,
    y: top - (props.height * scale - down) / 2 - padding,
    width: props.width * scale + padding * 2,
    height: props.height * scale + padding * 2,
  };
});

const boxPath = (x: number, y: number, width: number, height: number) =>
  `M${x},${y}h${width}v${height}h${-width}z`;

const mask = computed(() => {
  const { x, y, width, height, padding } = drawn.value;
  const view = shown.value;
  return (
    boxPath(
      x - padding,
      y - padding,
      width + padding * 2,
      height + padding * 2,
    ) + boxPath(view.x, view.y, view.width, view.height)
  );
});

let isPressed = false;
let hasPanned = false;

function onPress(event: MouseEvent): void {
  if (event.button !== 0 || event.ctrlKey) return;
  event.preventDefault();
  event.stopPropagation();
  isPressed = true;
  hasPanned = false;
}

function onDrag(event: MouseEvent): void {
  if (!isPressed || !d3Zoom.value || !d3Selection.value) return;
  if (event.movementX === 0 && event.movementY === 0) return;
  hasPanned = true;
  const { zoom } = viewport.value;
  const worldPerPixel = (drawn.value.scale * Math.max(1, zoom)) / zoom;
  d3Zoom.value.translateBy(
    d3Selection.value,
    -event.movementX * worldPerPixel,
    -event.movementY * worldPerPixel,
  );
}

useEventListener("mousemove", onDrag);
useEventListener("mouseup", () => {
  isPressed = false;
});

function suppressClickAfterDrag(event: MouseEvent): void {
  if (hasPanned) event.stopPropagation();
  hasPanned = false;
}

type NodeHook =
  | "miniMapNodeClick"
  | "miniMapNodeDoubleClick"
  | "miniMapNodeMouseEnter"
  | "miniMapNodeMouseMove"
  | "miniMapNodeMouseLeave";

function tell(hook: NodeHook, event: MouseEvent): void {
  const node =
    event.target instanceof Element ? findNode(event.target.id) : undefined;
  if (node) emits[hook]({ event, node });
}
</script>

<template>
  <Panel
    :position="PanelPosition.BottomRight"
    class="vue-flow__minimap pannable"
  >
    <svg
      :width="width"
      :height="height"
      :viewBox="`${drawn.x} ${drawn.y} ${drawn.width} ${drawn.height}`"
      role="img"
      :aria-labelledby="`vue-flow__minimap-${id}`"
      @mousedown="onPress"
      @click.capture="suppressClickAfterDrag"
    >
      <title :id="`vue-flow__minimap-${id}`">
        {{ t("dms.flow_canvas.minimap") }}
      </title>
      <g
        v-memo="[getNodesInitialized]"
        @click="tell('miniMapNodeClick', $event)"
        @dblclick="tell('miniMapNodeDoubleClick', $event)"
        @mouseover="tell('miniMapNodeMouseEnter', $event)"
        @mousemove="tell('miniMapNodeMouseMove', $event)"
        @mouseout="tell('miniMapNodeMouseLeave', $event)"
      >
        <FlowMinimapNode
          v-for="node in getNodesInitialized"
          :key="node.id"
          :node="node"
        />
      </g>
      <path class="vue-flow__minimap-mask" :d="mask" fill-rule="evenodd" />
    </svg>
  </Panel>
</template>
