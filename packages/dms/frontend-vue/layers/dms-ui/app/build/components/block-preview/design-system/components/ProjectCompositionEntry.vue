<script setup lang="ts">
import { computed, h, type FunctionalComponent } from "vue";
import { drawComposition } from "../../../../composition/drawComposition";
import type { CompositionPlace } from "../../../../utils/mockupAtomUsage";
import type {
  MockupUses,
  ProjectComposition,
} from "../../../../utils/projectCompositions";

/**
 * One named composition of the project in its lane: its name, what it is,
 * the props it declares, a small live preview drawn as the mockup draws it,
 * every prop at its default, and how many Compositions of every mockup use
 * it: those of the open mockup each a way there, the other mockups named. A click elsewhere selects it for the inspector.
 */
const props = defineProps<{
  composition: ProjectComposition;
  places: readonly CompositionPlace[];
  /** The other mockups that use it. */
  elsewhere: readonly MockupUses[];
  isSelected: boolean;
}>();
const emit = defineEmits<{ select: []; goTo: [place: CompositionPlace] }>();
const { t } = useI18n();
const K = "dms.mockup.design_system";

const propNames = computed(() => Object.keys(props.composition.props));
const used = computed(
  () =>
    props.places.length +
    props.elsewhere.reduce((sum, entry) => sum + entry.places, 0),
);
const NAMED_MOCKUPS = 3;
const alsoIn = computed(() => {
  if (!props.elsewhere.length) return "";
  const named = props.elsewhere
    .slice(0, NAMED_MOCKUPS)
    .map(({ mockup, places }) => `${mockup} (${places})`)
    .join(", ");
  const more = props.elsewhere.length - NAMED_MOCKUPS;
  const line = t(`${K}.composition_also_in`, { mockups: named });
  return more > 0
    ? `${line} ${t(`${K}.composition_more_mockups`, { count: more }, more)}`
    : line;
});
const Preview: FunctionalComponent = () =>
  props.composition.tree === undefined
    ? null
    : h("div", { class: "dms-project-composition-preview" }, [
        drawComposition(props.composition.tree, resolveDmsComponent),
      ]);
</script>

<template>
  <article
    class="dms-project-composition ring-default hover:ring-accented -mx-2 flex cursor-pointer flex-col gap-2.5 rounded-xl p-2 ring-1 transition-shadow"
    :class="{ 'ring-primary! ring-2': isSelected }"
    :data-dms-project-composition="composition.name"
    :aria-current="isSelected || undefined"
    @click.stop="emit('select')"
  >
    <header class="flex items-baseline gap-2">
      <p
        class="text-highlighted min-w-0 flex-1 truncate font-mono text-xs font-semibold"
        data-dms-project-composition-name
      >
        {{ composition.name }}
      </p>
      <span
        class="text-muted shrink-0 text-xs"
        data-dms-project-composition-used
      >
        {{ t(`${K}.composition_used`, { count: used }, used) }}
      </span>
    </header>
    <p
      v-if="composition.description"
      class="text-muted line-clamp-2 text-xs leading-relaxed"
    >
      {{ composition.description }}
    </p>
    <ul
      v-if="propNames.length"
      class="flex flex-wrap gap-1"
      :aria-label="t(`${K}.composition_props`)"
    >
      <li
        v-for="name in propNames"
        :key="name"
        class="bg-elevated text-toned rounded px-1.5 py-0.5 font-mono text-[11px]"
        data-dms-project-composition-prop
      >
        {{ name }}
      </li>
    </ul>
    <p
      v-if="composition.invalid"
      class="text-warning flex items-start gap-1.5 text-xs"
      data-dms-project-composition-invalid
    >
      <UIcon name="i-ph-warning" class="mt-0.5 size-3.5 shrink-0" />
      <span class="min-w-0 break-words">{{ composition.invalid }}</span>
    </p>
    <div
      v-else
      class="bg-muted pointer-events-none max-h-56 overflow-hidden rounded-lg p-3"
      aria-hidden="true"
      data-dms-project-composition-sample
    >
      <Preview />
    </div>
    <p
      v-if="alsoIn"
      class="text-muted truncate text-xs"
      :title="alsoIn"
      data-dms-project-composition-elsewhere
    >
      {{ alsoIn }}
    </p>
    <ul v-if="places.length" class="flex flex-col">
      <li
        v-for="place in places"
        :key="`${place.page}${place.pointer}`"
        class="flex items-center gap-2"
      >
        <span class="text-toned min-w-0 flex-1 truncate text-xs">
          {{ place.pageTitle }}
          <template v-if="place.builtBy">
            ·
            <span class="text-muted font-mono text-[11px]">
              {{ t(`${K}.composition_built_by`, { component: place.builtBy }) }}
            </span>
          </template>
        </span>
        <button
          type="button"
          class="text-muted hover:text-highlighted hover:bg-elevated focus-visible:ring-primary flex shrink-0 items-center gap-1 rounded-md px-2 py-1 text-xs outline-none focus-visible:ring-2"
          data-dms-project-composition-go-to
          @click.stop="emit('goTo', place)"
        >
          {{ t(`${K}.go_to`) }}
          <UIcon name="i-ph-arrow-right" class="size-3.5" />
        </button>
      </li>
    </ul>
  </article>
</template>

<style scoped>
.dms-project-composition-preview {
  zoom: 0.5;
}
</style>
