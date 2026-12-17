<script setup lang="ts">
import { h, inject, type FunctionalComponent } from "vue";
import { drawComposition } from "../../../../composition/drawComposition";
import { COMPONENTS_PROJECT } from "../../../../composables/block-preview/componentsProject";
import { injectDesignSurface } from "../../../../composables/block-preview/useDesignSurface";
import type { CardReach } from "../../../../utils/canvasReach";
import { compositionCardId } from "../../../../utils/designComposition";
import type { ProjectComposition } from "../../../../utils/projectCompositions";
import CanvasNameTile from "./CanvasNameTile.vue";
import DesignSurfaceAtoms from "./DesignSurfaceAtoms.vue";
import ReachTint from "./ReachTint.vue";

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
  usedOf: (composition: ProjectComposition) => number;
}>();
const emit = defineEmits<{ select: [name: string] }>();
const project = inject(COMPONENTS_PROJECT, undefined);
const surface = injectDesignSurface();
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
    <article
      v-for="composition in props.compositions"
      :key="composition.name"
      class="dms-component-card relative w-136 rounded-2xl"
      :data-dms-component-card="compositionCardId(composition.name)"
      :data-dms-project-composition="composition.name"
      :data-selected="props.selected === composition.name || undefined"
      :data-reached="
        props.reach?.has(compositionCardId(composition.name)) || undefined
      "
      :aria-label="composition.name"
      :aria-current="props.selected === composition.name || undefined"
      @click.stop="emit('select', composition.name)"
    >
      <div
        class="dms-component-card-label absolute bottom-full left-0 flex origin-bottom-left items-center gap-1.5 pb-2 text-xs"
        data-dms-canvas-label
      >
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
          {{ props.usedOf(composition) }}×
        </span>
      </div>
      <div class="contents" data-dms-component-card-surface>
        <div
          class="dms-component-card-body bg-default text-default ring-default relative isolate min-h-48 overflow-hidden rounded-2xl p-5 shadow-sm ring-1"
          :class="surface.binding.value.class"
          data-dms-component-card-body
          data-dms-design-surface
        >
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
          <CanvasNameTile
            :name="composition.name"
            :tone="
              composition.invalid || composition.pending ? 'warning' : undefined
            "
          />
          <ReachTint
            v-if="props.reach?.get(compositionCardId(composition.name))"
            :reach="props.reach.get(compositionCardId(composition.name))!"
          />
        </div>
      </div>
      <span
        class="dms-component-card-frame pointer-events-none absolute inset-0 rounded-2xl"
        :class="surface.binding.value.class"
        aria-hidden="true"
        data-dms-component-card-frame
      />
    </article>
  </div>
</template>

<style scoped>
.dms-project-grid {
  grid-template-columns: repeat(5, 34rem);
}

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
</style>
