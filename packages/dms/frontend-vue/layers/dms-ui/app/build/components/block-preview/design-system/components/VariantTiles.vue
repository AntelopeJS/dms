<script setup lang="ts">
import { computed, ref, type CSSProperties } from "vue";
import { injectDesignSurface } from "../../../../composables/block-preview/useDesignSurface";
import type { RegistryVariant } from "../../../../utils/designRegistry";
import {
  type AtomName,
  atomKey,
  variantLabel,
} from "../../../../utils/designComponents";
import type { AtomUsage } from "../../../../utils/mockupAtomUsage";
import { moveRadio, radioTabindex } from "../../../../utils/radioKeys";
import DesignAtomSample from "./DesignAtomSample.vue";
import DesignSurfaceAtoms from "./DesignSurfaceAtoms.vue";

/**
 * The variants of the atom the inspector tunes, as compact live tiles in two
 * columns, each drawn by the real atom in the project's design over its name,
 * so a click switches variant. The tile tuned is the one with the accent
 * border, the only mark of the selection. Past six variants, five tiles show,
 * the tuned one always among them, and a last tile opens a searchable list of
 * every variant. A variant the mockup does not use yet has its name muted.
 * The samples sit outside the editor's chrome, so the Tuner's shapes reach
 * them as they reach the canvas.
 */
const props = defineProps<{
  variant: RegistryVariant;
  variants: readonly RegistryVariant[];
  usages: readonly AtomUsage[];
}>();
const emit = defineEmits<{ pick: [sample: RegistryVariant] }>();
const { t, te } = useI18n();
const K = "dms.mockup.design_system";
const surface = injectDesignSurface();

const MAX_TILES = 6;
const FILLS_TILE: ReadonlySet<AtomName> = new Set([
  "input",
  "card",
  "kpi",
  "table",
  "tabs",
  "sidebar",
  "nav",
]);

const label = (sample: RegistryVariant): string =>
  variantLabel(sample.atom, sample.variant, t, te);
const countOf = (sample: RegistryVariant): number =>
  props.usages.filter(
    (usage) => usage.atom === sample.atom && usage.variant === sample.variant,
  ).length;
const isCurrent = (sample: RegistryVariant): boolean =>
  atomKey(sample.atom, sample.variant) ===
  atomKey(props.variant.atom, props.variant.variant);
function sampleStyle(sample: RegistryVariant, zoom: number): CSSProperties {
  return FILLS_TILE.has(sample.atom)
    ? { width: "20rem", zoom: zoom / 2 }
    : { zoom };
}

const tiles = computed(() => {
  const all = props.variants;
  if (all.length <= MAX_TILES) return { shown: all, hidden: 0 };
  const first = all.slice(0, MAX_TILES - 1);
  const current = all.find(isCurrent);
  const shown =
    !current || first.includes(current)
      ? first
      : [...first.slice(0, -1), current];
  return { shown, hidden: all.length - shown.length };
});

const isOpen = ref(false);
const query = ref("");
const fold = (text: string): string =>
  text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLocaleLowerCase();
const found = computed(() => {
  const wanted = fold(query.value.trim());
  return props.variants.filter((sample) =>
    fold(label(sample)).includes(wanted),
  );
});

function pick(sample: RegistryVariant): void {
  isOpen.value = false;
  query.value = "";
  emit("pick", sample);
}
</script>

<template>
  <div class="relative isolate px-4 pt-3 pb-4" data-dms-components-variants>
    <div
      class="border-default border-b-thin absolute inset-0 -z-10"
      aria-hidden="true"
    />
    <div
      class="grid grid-cols-2 gap-1.5"
      role="radiogroup"
      :aria-label="t(`${K}.variant`)"
      @keydown="moveRadio"
    >
      <UTooltip
        v-for="(sample, index) in tiles.shown"
        :key="atomKey(sample.atom, sample.variant)"
        :content="{ 'data-dms-chrome': '' }"
        :text="
          t(`${K}.tuner.uses`, { count: countOf(sample) }, countOf(sample))
        "
      >
        <div
          role="radio"
          :tabindex="radioTabindex(index, tiles.shown.findIndex(isCurrent))"
          class="group relative flex min-w-0 cursor-pointer flex-col rounded-lg text-start outline-none"
          :class="{ 'col-span-2': variants.length === 1 }"
          :aria-checked="isCurrent(sample)"
          :aria-label="label(sample)"
          :data-dms-components-variant="atomKey(sample.atom, sample.variant)"
          @click="emit('pick', sample)"
          @keydown.enter.prevent="emit('pick', sample)"
          @keydown.space.prevent="emit('pick', sample)"
        >
          <span
            class="pointer-events-none absolute inset-0 rounded-lg transition-shadow"
            :class="[
              isCurrent(sample)
                ? 'ring-primary ring-2'
                : 'ring-default group-hover:ring-accented group-focus-visible:ring-primary ring group-focus-visible:ring-2',
            ]"
            aria-hidden="true"
          />
          <span
            class="bg-default m-px flex h-7.5 items-center justify-center overflow-hidden rounded-t-md px-1"
            :class="surface.binding.value.class"
            :style="surface.binding.value.style"
            data-dms-design-surface
            aria-hidden="true"
            inert
          >
            <span
              class="pointer-events-none"
              :style="sampleStyle(sample, 0.75)"
            >
              <DesignSurfaceAtoms>
                <DesignAtomSample :sample="sample" />
              </DesignSurfaceAtoms>
            </span>
          </span>
          <span
            class="text-2xs truncate px-2 pb-0.5 leading-4 first-letter:uppercase"
            :class="[
              countOf(sample) ? 'text-toned' : 'text-dimmed',
              { 'text-highlighted font-medium': isCurrent(sample) },
            ]"
          >
            {{ label(sample) }}
          </span>
        </div>
      </UTooltip>
      <UPopover
        v-if="tiles.hidden"
        v-model:open="isOpen"
        :content="{
          side: 'bottom',
          align: 'end',
          sideOffset: 6,
          'data-dms-chrome': '',
        }"
        :ui="{ content: 'bg-transparent shadow-none ring-0' }"
      >
        <DmsRowButton
          class="ring-default hover:ring-accented w-auto min-w-0 flex-col justify-center gap-0 rounded-lg ring hover:bg-transparent"
          aria-haspopup="dialog"
          :aria-expanded="isOpen"
          :aria-label="t(`${K}.variants_more`, { count: tiles.hidden })"
          data-dms-components-variant-more
        >
          <span class="text-highlighted text-sm font-semibold tabular-nums">
            +{{ tiles.hidden }}
          </span>
          <span class="text-muted text-2xs leading-4">
            {{ t(`${K}.variants_all`) }}
          </span>
        </DmsRowButton>
        <template #content>
          <div
            class="relative isolate w-72"
            data-dms-components-variant-list
            data-dms-canvas-cover
          >
            <div
              class="bg-default ring-default absolute inset-0 -z-10 rounded-lg shadow-xl ring"
              aria-hidden="true"
            />
            <div class="p-1.5">
              <UInput
                v-model="query"
                size="sm"
                icon="i-ph-magnifying-glass"
                autofocus
                class="w-full"
                :placeholder="t(`${K}.variants_search`)"
                :aria-label="t(`${K}.variants_search`)"
                data-dms-components-variant-search
                @keydown.enter.prevent="found[0] && pick(found[0])"
              />
            </div>
            <ul class="max-h-72 overflow-y-auto px-1.5 pb-1.5" role="listbox">
              <li
                v-for="sample in found"
                :key="atomKey(sample.atom, sample.variant)"
                role="option"
                tabindex="0"
                class="group relative isolate flex cursor-pointer items-center gap-2.5 rounded-md p-1 outline-none"
                :aria-selected="isCurrent(sample)"
                :data-dms-components-variant-option="
                  atomKey(sample.atom, sample.variant)
                "
                @click="pick(sample)"
                @keydown.enter.prevent="pick(sample)"
                @keydown.space.prevent="pick(sample)"
              >
                <span
                  class="group-hover:bg-elevated group-focus-visible:bg-elevated absolute inset-0 -z-10 rounded-md"
                  aria-hidden="true"
                />
                <span
                  class="bg-default ring-default flex h-7 w-16 shrink-0 items-center justify-center overflow-hidden rounded ring"
                  :class="surface.binding.value.class"
                  :style="surface.binding.value.style"
                  data-dms-design-surface
                  aria-hidden="true"
                  inert
                >
                  <span
                    class="pointer-events-none"
                    :style="sampleStyle(sample, 0.5)"
                  >
                    <DesignSurfaceAtoms>
                      <DesignAtomSample :sample="sample" />
                    </DesignSurfaceAtoms>
                  </span>
                </span>
                <span
                  class="flex min-w-0 flex-1 items-center gap-2 pe-1 text-xs"
                >
                  <span
                    class="min-w-0 flex-1 truncate first-letter:uppercase"
                    :class="
                      isCurrent(sample)
                        ? 'text-highlighted font-medium'
                        : 'text-default'
                    "
                  >
                    {{ label(sample) }}
                  </span>
                  <span class="text-dimmed shrink-0 tabular-nums">
                    {{ countOf(sample) }}
                  </span>
                  <UIcon
                    v-if="isCurrent(sample)"
                    name="i-ph-check"
                    class="text-primary size-3.5 shrink-0"
                  />
                </span>
              </li>
              <li
                v-if="!found.length"
                class="text-muted px-2 py-3 text-center text-xs"
              >
                {{ t(`${K}.variants_none`) }}
              </li>
            </ul>
          </div>
        </template>
      </UPopover>
    </div>
  </div>
</template>
