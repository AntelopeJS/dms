<script setup lang="ts">
import type { PreviewRect } from "../../../../utils/blockPreviewMessages";
import type { CardReach } from "../../../../utils/canvasReach";

/**
 * What a hovered "Apply to" choice would change in a card, drawn in its body
 * as a soft tint of the accent, 20% on a light canvas and 16% on a dark
 * one, and never a ring, so it cannot stack
 * on the card's selection ring or on a row's. The whole body, or one band
 * behind each run of rows or figures, sits under their samples, which keep
 * their colours. Around each instance in a molecule or an organism, a pad is
 * drawn outside the instance only; pads that meet make one field, never a
 * tint laid twice.
 */
const props = defineProps<{ reach: CardReach }>();

const box = (rect: PreviewRect) => ({
  left: `${rect.x}px`,
  top: `${rect.y}px`,
  width: `${rect.width}px`,
  height: `${rect.height}px`,
});
</script>

<template>
  <span
    v-if="props.reach.kind === 'card'"
    class="dms-reach-tint pointer-events-none absolute inset-0 -z-10"
    aria-hidden="true"
    data-dms-canvas-mark="reach"
    data-dms-canvas-mark-for="card"
  />
  <template v-else-if="props.reach.kind === 'bands'">
    <span
      v-for="(band, index) in props.reach.bands"
      :key="index"
      class="dms-reach-tint pointer-events-none absolute -z-10 rounded-xl"
      :style="box(band)"
      aria-hidden="true"
      data-dms-canvas-mark="reach"
      data-dms-canvas-mark-for="band"
    />
  </template>
  <div
    v-else
    class="dms-reach-pads pointer-events-none absolute inset-0 z-10"
    aria-hidden="true"
  >
    <span
      v-for="(pad, index) in props.reach.pads"
      :key="index"
      class="dms-reach-pad absolute"
      :style="{ ...box(pad), borderRadius: pad.radius }"
      data-dms-canvas-mark="reach"
      data-dms-canvas-mark-for="pad"
    />
  </div>
</template>

<style scoped>
.dms-reach-tint {
  background: color-mix(
    in oklab,
    var(--ui-primary) var(--dms-reach-tint, 20%),
    transparent
  );
}

.dms-reach-pads {
  opacity: 0.22;
}

.dms-reach-pad {
  box-shadow: 0 0 0 max(3px, calc(var(--dms-line, 1px) * 4)) var(--ui-primary);
}
</style>
