<script setup lang="ts">
import { computed, type FunctionalComponent } from "vue";
import { drawComposition } from "../../../../composition/drawComposition";
import { injectDesignSurface } from "../../../../composables/block-preview/useDesignSurface";
import type { CardReach } from "../../../../utils/canvasReach";
import type { ProjectComposition } from "../../../../utils/projectCompositions";
import DesignSurfaceAtoms from "./DesignSurfaceAtoms.vue";
import ReachTint from "./ReachTint.vue";

/**
 * A project composition drawn in Focus, as the centre and each neighbour
 * show it: its name above it in the user's own scheme and its tree on a
 * surface of the design in the canvas's scheme, or that it waits to be
 * composed, ringed in the accent while it is the node in focus, tinted where
 * a hovered "Apply to" choice reaches it. It takes no pointer: the node
 * around it does.
 */
const props = defineProps<{
  entry: ProjectComposition;
  /** What a hovered "Apply to" choice would change in it, none when nothing. */
  reach: CardReach | undefined;
  /** The node in focus: ringed in the accent. */
  isCenter: boolean;
}>();

const { t } = useI18n();
const K = "dms.mockup.design_system";
const surface = injectDesignSurface();
const tree = computed(() => props.entry.tree);

const Drawn: FunctionalComponent<{
  tree: Exclude<ProjectComposition["tree"], undefined>;
}> = ({ tree: drawn }) => drawComposition(drawn, resolveDmsComponent);
Drawn.props = ["tree"];
</script>

<template>
  <article class="w-136" :aria-label="entry.name">
    <p class="text-highlighted pb-2 text-xs font-medium">
      {{ entry.name }}
    </p>
    <div
      class="bg-default text-default ring-default relative isolate min-h-48 overflow-hidden rounded-lg p-5 shadow-sm"
      :class="[
        isCenter ? 'ring-primary ring-2' : 'ring',
        surface.binding.value.class,
      ]"
      :style="surface.binding.value.style"
      data-dms-design-surface
    >
      <div v-if="entry.pending" class="flex flex-col items-start gap-3">
        <UBadge color="warning" variant="subtle" size="sm">
          {{ t(`${K}.to_compose`) }}
        </UBadge>
        <p class="text-muted text-sm">{{ t(`${K}.to_compose_hint`) }}</p>
      </div>
      <div v-else class="pointer-events-none">
        <DesignSurfaceAtoms>
          <Drawn v-if="tree !== undefined" :tree="tree" />
          <p v-else class="text-warning text-sm">{{ entry.invalid }}</p>
        </DesignSurfaceAtoms>
      </div>
      <ReachTint v-if="reach" :reach="reach" />
    </div>
  </article>
</template>
