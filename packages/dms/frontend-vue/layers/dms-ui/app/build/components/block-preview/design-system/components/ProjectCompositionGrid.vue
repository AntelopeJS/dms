<script setup lang="ts">
import { h, inject, type FunctionalComponent } from "vue";
import { drawComposition } from "../../../../composition/drawComposition";
import { COMPONENTS_PROJECT } from "../../../../composables/block-preview/componentsProject";
import type { CardReach } from "../../../../utils/canvasReach";
import { compositionCardId } from "../../../../utils/designComposition";
import type { ProjectComposition } from "../../../../utils/projectCompositions";
import CanvasCardFrame from "./CanvasCardFrame.vue";
import DesignSurfaceAtoms from "./DesignSurfaceAtoms.vue";

/**
 * The project's named compositions on the Components canvas: a card each, its
 * composition drawn whole at natural size, in a grid of five columns ordered
 * as listed, each row as tall as its tallest card; its name tile takes the
 * place of its label while the canvas is zoomed out past the tile zoom. One a
 * sketch was converted into, which no file defines yet, is marked to compose,
 * with a way to ask the agent to compose it when the open mockup has the
 * sketch. Each card's box binds the canvas's scheme, its label above it stays
 * in the user's own.
 */
const props = defineProps<{
  compositions: readonly ProjectComposition[];
  reach: ReadonlyMap<string, CardReach> | undefined;
  selected: string | undefined;
}>();
const emit = defineEmits<{ select: [name: string] }>();
const project = inject(COMPONENTS_PROJECT, undefined);
const { t } = useI18n();
const K = "dms.mockup.design_system";

const Drawn: FunctionalComponent<{ composition: ProjectComposition }> = ({
  composition,
}) =>
  composition.tree === undefined
    ? h("p", { class: "text-warning text-sm" }, composition.invalid)
    : drawComposition(composition.tree, resolveDmsComponent);
Drawn.props = ["composition"];
</script>

<template>
  <div
    class="dms-project-grid grid items-start gap-x-16 gap-y-24"
    data-dms-project-grid
  >
    <CanvasCardFrame
      v-for="composition in props.compositions"
      :key="composition.name"
      class="w-136"
      :card-id="compositionCardId(composition.name)"
      :composition="composition.name"
      :title="composition.name"
      :is-selected="props.selected === composition.name"
      :reach="props.reach?.get(compositionCardId(composition.name))"
      body-class="min-h-48 p-5"
      :tile-tone="
        composition.invalid || composition.pending ? 'warning' : undefined
      "
      @select="emit('select', composition.name)"
    >
      <template #label>
        <div class="flex items-center gap-1.5 pb-2 text-xs">
          <UIcon name="i-ph-stack" class="text-muted size-3.5 shrink-0" />
          <span
            class="font-label min-w-0 truncate font-medium"
            :class="
              props.reach?.has(compositionCardId(composition.name))
                ? 'text-primary'
                : 'text-highlighted'
            "
          >
            {{ composition.name }}
          </span>
          <span class="text-muted ms-auto shrink-0 tabular-nums">
            {{ project?.usedOf(composition) ?? 0 }}×
          </span>
        </div>
      </template>
      <div
        v-if="composition.pending"
        class="flex flex-col items-start gap-3"
        data-dms-project-composition-pending
      >
        <UBadge color="warning" variant="subtle" size="sm">
          {{ t(`${K}.to_compose`) }}
        </UBadge>
        <p class="text-muted text-sm">{{ t(`${K}.to_compose_hint`) }}</p>
        <UButton
          v-if="project?.placesOf(composition.name).length"
          color="primary"
          variant="soft"
          size="sm"
          icon="i-ph-sparkle"
          data-dms-project-composition-compose
          @click.stop="project.compose(composition.name)"
        >
          {{ t(`${K}.to_compose_ask`) }}
        </UButton>
      </div>
      <div
        v-else
        class="pointer-events-none"
        data-dms-project-composition-sample
      >
        <DesignSurfaceAtoms>
          <Drawn :composition="composition" />
        </DesignSurfaceAtoms>
      </div>
    </CanvasCardFrame>
  </div>
</template>

<style scoped>
.dms-project-grid {
  grid-template-columns: repeat(5, 34rem);
}
</style>
