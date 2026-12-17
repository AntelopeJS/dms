<script setup lang="ts">
import { BaseEdge, type EdgeProps } from "@vue-flow/core";
import { computed } from "vue";
import { isString } from "../../../../../dms-core/app/utils/type-check";
import { arcPath, type RelationFocus } from "../../utils/mockupDiagram";

/**
 * The edge of a relation: an arc from the relation column's row to the
 * target's key row, with the column's name over it on a halo of the canvas'
 * colour, so that the name reads over the line it labels. It is drawn as
 * every link of the canvases is (`MockupLinkHeads`): one pixel wide in the
 * border colour, ending in a small head. Attached to the table a click
 * opened, the arc, its head and its name turn primary; apart from it, they
 * fade.
 */
const props = defineProps<EdgeProps>();

const arc = computed(() => arcPath(props));
const focus = computed((): RelationFocus | undefined => props.data?.focus);
const arcStyle = computed(() => ({
  ...props.style,
  stroke:
    focus.value === "active"
      ? "var(--ui-primary)"
      : "var(--ui-border-accented)",
  strokeWidth: 1,
}));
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
      class="text-2xs font-label pointer-events-none stroke-(--ui-bg-muted) font-medium select-none [paint-order:stroke]"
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
