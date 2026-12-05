<script setup lang="ts">
import { h, type FunctionalComponent } from "vue";
import { drawComposition } from "../../../../composition/drawComposition";
import type { CardReach } from "../../../../utils/canvasReach";
import { compositionCardId } from "../../../../utils/designComposition";
import type { ProjectComposition } from "../../../../utils/projectCompositions";
import CanvasNameTile from "./CanvasNameTile.vue";
import ReachTint from "./ReachTint.vue";

/**
 * The project's named compositions on the Components canvas: a card each, its
 * composition drawn whole at natural size, in a grid of five columns ordered
 * as listed, each row as tall as its tallest card; its name tile takes the
 * place of its label while the canvas is zoomed out past the tile zoom.
 */
const props = defineProps<{
  compositions: readonly ProjectComposition[];
  reach: ReadonlyMap<string, CardReach> | undefined;
  selected: string | undefined;
  usedOf: (composition: ProjectComposition) => number;
}>();
const emit = defineEmits<{ select: [name: string] }>();

const Drawn: FunctionalComponent<{ composition: ProjectComposition }> = ({
  composition,
}) =>
  composition.tree === undefined
    ? h("p", { class: "text-warning text-sm" }, composition.invalid)
    : drawComposition(composition.tree, resolveDmsComponent);
Drawn.props = ["composition"];
</script>

<template>
  <div class="dms-project-grid grid items-start gap-x-16 gap-y-24" data-dms-project-grid>
    <article
      v-for="composition in props.compositions"
      :key="composition.name"
      class="dms-component-card relative w-[34rem] rounded-2xl"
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
          class="min-w-0 truncate font-mono font-medium"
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
      <div
        class="dms-component-card-body bg-default text-default ring-default relative isolate min-h-[12rem] overflow-hidden rounded-2xl p-5 shadow-sm ring-1"
        data-dms-component-card-body
      >
        <div class="pointer-events-none" data-dms-project-composition-sample>
          <Drawn :composition="composition" />
        </div>
        <CanvasNameTile
          :name="composition.name"
          :tone="composition.invalid ? 'warning' : undefined"
        />
        <ReachTint
          v-if="props.reach?.get(compositionCardId(composition.name))"
          :reach="props.reach.get(compositionCardId(composition.name))!"
        />
      </div>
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

.dms-component-card-body {
  outline: calc(var(--dms-line, 1px) * 2) solid transparent;
  outline-offset: calc(var(--dms-line, 1px) * 6);
}

.dms-component-card:hover .dms-component-card-body {
  outline-color: var(--ui-border-accented);
}

.dms-component-card[data-selected] .dms-component-card-body {
  outline-width: calc(var(--dms-line, 1px) * 2.5);
  outline-color: var(--ui-primary);
}
</style>
