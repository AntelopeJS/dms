<script setup lang="ts">
import { BaseEdge, type EdgeProps } from "@vue-flow/core";
import { computed } from "vue";
import { isString } from "../../../../../dms-core/app/utils/type-check";
import { arcPath } from "../../utils/mockupDiagram";

/**
 * The edge of a relation: an arc from the relation column's row to the
 * target's key row, with the column's name over it on a halo of the canvas'
 * colour, so that the name reads over the line it labels.
 */
const props = defineProps<EdgeProps>();

const arc = computed(() => arcPath(props));
const label = computed(() => (isString(props.label) ? props.label : undefined));
</script>

<template>
  <BaseEdge
    :id="id"
    :path="arc.path"
    :marker-end="markerEnd"
    :marker-start="markerStart"
    :style="style"
    :interaction-width="interactionWidth"
  />
  <text
    v-if="label"
    class="pointer-events-none fill-(--ui-text-muted) stroke-(--ui-bg-muted) font-mono text-[10.5px] font-medium select-none [paint-order:stroke]"
    stroke-width="4"
    stroke-linejoin="round"
    :x="arc.labelX"
    :y="arc.labelY"
    text-anchor="middle"
    dominant-baseline="middle"
    :data-dms-mockup-database-edge-label="id"
  >
    {{ label }}
  </text>
</template>
