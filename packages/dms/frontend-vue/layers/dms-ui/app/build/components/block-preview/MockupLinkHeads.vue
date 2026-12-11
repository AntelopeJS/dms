<script setup lang="ts">
import type { MockupLinkState } from "../../utils/canvasLinks";

/**
 * The arrow heads of a canvas's links, one at rest and one lit, as `<defs>`
 * of the SVG that draws them. With the `dms-mockup-link` class on its paths,
 * a link is one screen pixel wide and ends in a head five times that, in the
 * border colour at rest and the primary colour once lit; a faded link keeps
 * its rest look, fainter. The Overview, the Components canvas and Focus draw
 * their links this way; the Database canvas draws the same look with Vue
 * Flow's own marker.
 */
const props = defineProps<{ id: string }>();
const HEADS = ["rest", "lit"] as const satisfies readonly MockupLinkState[];
</script>

<template>
  <defs>
    <marker
      v-for="state in HEADS"
      :id="`${props.id}-${state}`"
      :key="state"
      viewBox="0 0 10 10"
      refX="9"
      refY="5"
      markerWidth="5"
      markerHeight="5"
      orient="auto-start-reverse"
    >
      <path
        d="M 0 0 L 10 5 L 0 10 z"
        :class="`dms-mockup-link-head-${state}`"
      />
    </marker>
  </defs>
</template>

<style>
.dms-mockup-link {
  fill: none;
  stroke: var(--ui-border-accented);
  stroke-width: var(--dms-line, 1px);
  stroke-linecap: round;
  transition:
    opacity 0.2s,
    stroke 0.2s;
}

.dms-mockup-link[data-state="lit"] {
  stroke: var(--ui-primary);
}

.dms-mockup-link[data-state="faded"] {
  opacity: 0.45;
}

.dms-mockup-link-head-rest {
  fill: var(--ui-border-accented);
}

.dms-mockup-link-head-lit {
  fill: var(--ui-primary);
}
</style>
