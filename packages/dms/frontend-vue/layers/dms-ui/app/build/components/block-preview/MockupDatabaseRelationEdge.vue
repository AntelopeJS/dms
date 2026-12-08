<script setup lang="ts">
import { BaseEdge, type EdgeProps } from "@vue-flow/core";
import { computed } from "vue";
import type { RelationFocus } from "../../utils/mockupDiagram";
import { isString } from "../../../../../dms-core/app/utils/type-check";
import { arcPath } from "../../utils/mockupDiagram";

/**
 * The edge of a relation: an arc from the relation column's row to the
 * target's key row, with the column's name over it on a halo of the canvas'
 * colour, so that the name reads over the line it labels. Attached to the
 * open table, the arc turns primary and thicker and its name primary too;
 * apart from it, the arc and its name fade.
 */
const props = defineProps<EdgeProps>();

const arc = computed(() => arcPath(props));
const focus = computed((): RelationFocus | undefined => props.data?.focus);
const arcStyle = computed(() =>
  focus.value === "active"
    ? {
        ...props.style,
        stroke: "var(--ui-color-primary-500)",
        strokeWidth: 2,
      }
    : props.style,
);
const label = computed(() => (isString(props.label) ? props.label : undefined));
</script>

<template>
  <g
    class="transition-opacity"
    :class="{ 'opacity-45': focus === 'faded' }"
    :data-focus="focus"
  >
    <BaseEdge
      :id="id"
      :path="arc.path"
      :marker-end="markerEnd"
      :marker-start="markerStart"
      :style="arcStyle"
      :interaction-width="interactionWidth"
    />
    <text
      v-if="label"
      class="text-2xs pointer-events-none stroke-(--ui-bg-muted) font-mono font-medium select-none [paint-order:stroke]"
      :class="focus === 'active' ? 'fill-primary' : 'fill-(--ui-text-muted)'"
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
  </g>
</template>
