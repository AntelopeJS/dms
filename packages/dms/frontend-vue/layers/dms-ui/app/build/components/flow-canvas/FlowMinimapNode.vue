<script setup lang="ts">
import type { GraphNode } from "@vue-flow/core";
import { isFunction } from "#dms-core/app/utils/type-check";

defineProps<{
  /** The node to draw, read here so that moving it redraws this rectangle alone. */
  node: GraphNode;
}>();

const CORNER_RADIUS = 5;
</script>

<template>
  <rect
    v-if="!node.hidden"
    :id="node.id"
    class="vue-flow__minimap-node"
    :class="{ selected: node.selected, dragging: node.dragging }"
    :style="isFunction(node.style) ? undefined : node.style"
    :x="node.computedPosition.x"
    :y="node.computedPosition.y"
    :rx="CORNER_RADIUS"
    :ry="CORNER_RADIUS"
    :width="node.dimensions.width"
    :height="node.dimensions.height"
    shape-rendering="crispEdges"
  />
</template>
