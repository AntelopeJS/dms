<script setup lang="ts">
import type { VNode } from "vue";
import { injectDesignSurface } from "../../../../composables/block-preview/useDesignSurface";
import type { CardReach } from "../../../../utils/canvasReach";
import CanvasNameTile from "./CanvasNameTile.vue";
import ReachTint from "./ReachTint.vue";

/**
 * Shared frame of a Components canvas card: floating zoom-invariant label,
 * surface-bound rounded body with name tile and reach tint, and selection /
 * hover outline.
 */
export interface CanvasCardFrameProps {
  cardId: string;
  title: string;
  isSelected: boolean;
  reach: CardReach | undefined;
  bodyClass?: string;
  tileTone?: "warning";
  composition?: string;
}

defineProps<CanvasCardFrameProps>();
const emit = defineEmits<{ select: [] }>();
defineSlots<{
  label: () => VNode[];
  default: () => VNode[];
}>();

const surface = injectDesignSurface();
</script>

<template>
  <article
    class="dms-component-card relative rounded-2xl"
    :data-dms-component-card="cardId"
    :data-dms-project-composition="composition"
    :data-selected="isSelected || undefined"
    :data-reached="reach ? true : undefined"
    :aria-label="title"
    :aria-current="isSelected || undefined"
    @click.stop="emit('select')"
  >
    <div
      class="dms-component-card-label absolute bottom-full left-0 origin-bottom-left"
      data-dms-canvas-label
    >
      <slot name="label" />
    </div>
    <div class="contents" data-dms-component-card-surface>
      <div
        class="dms-component-card-body bg-default text-default ring-default relative isolate overflow-hidden rounded-2xl shadow-sm ring transition-colors duration-300"
        :class="[bodyClass, surface.binding.value.class]"
        data-dms-component-card-body
        data-dms-design-surface
      >
        <slot />
        <CanvasNameTile :name="title" :tone="tileTone" />
        <ReachTint v-if="reach" :reach="reach" />
      </div>
    </div>
    <span
      class="dms-component-card-frame pointer-events-none absolute inset-0 rounded-2xl"
      :class="surface.binding.value.class"
      aria-hidden="true"
      data-dms-component-card-frame
    />
  </article>
</template>

<style scoped>
.dms-component-card-label {
  width: calc(100% * var(--dms-zoom, 1));
  transform: scale(calc(1 / var(--dms-zoom, 1)));
}

.dms-component-card-frame {
  outline: calc(var(--dms-line, 1px) * 2) solid transparent;
  outline-offset: calc(var(--dms-line, 1px) * 6);
}

.dms-component-card:hover .dms-component-card-frame {
  outline-color: var(--ui-border-accented);
}

.dms-component-card[data-selected] .dms-component-card-frame {
  outline-width: calc(var(--dms-line, 1px) * 2.5);
  outline-color: var(--ui-primary);
}

.dms-component-card:hover :deep([data-dms-component-card-pages]) {
  opacity: 1;
}
</style>
