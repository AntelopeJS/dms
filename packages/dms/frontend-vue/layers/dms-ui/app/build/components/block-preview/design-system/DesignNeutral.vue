<script setup lang="ts">
import { computed, ref, shallowRef, watch } from "vue";
import type { DesignSystem } from "../../../composables/block-preview/useDesignSystem";
import type { DesignValues } from "../../../utils/designSystem";
import { type DesignChange, patchOf } from "../../../utils/designSystemEdits";
import {
  type DesignPalette,
  neutralPalettes,
  ownRolePalette,
  seedColor,
} from "../../../utils/designSystemView";
import DesignColorField from "./DesignColorField.vue";

/**
 * The neutral role, which also draws the canvas, the sidebar, the borders
 * and the text: a colour to make it from, its chroma capped, and the tiles
 * to pick from. 'DMS' gives the surfaces back to the DMS default; every
 * other tile is a palette, 'neutral' Tailwind's true grey. Each tile draws
 * what it applies: a palette its steps, 'DMS' and 'neutral' what the design
 * compiles to with them.
 */
const props = defineProps<{
  design: DesignSystem;
  palettes: readonly DesignPalette[];
  disabled: boolean;
}>();
const emit = defineEmits<{ change: [change: DesignChange] }>();
const { t } = useI18n();
const K = "dms.mockup.design_system";

const { snapshot } = props.design;
const THUMB_STEPS = ["100", "300", "500", "700", "900"] as const;
/** The surfaces of the DMS default nearest the steps a palette tile draws. */
const DMS_SURFACES = [
  "--ui-bg-elevated",
  "--ui-border-accented",
  "--ui-text-dimmed",
  "--ui-text-toned",
  "--ui-text-highlighted",
] as const;

const document = computed(() => snapshot.value?.document);
const ownNeutral = computed(() => ownRolePalette(document.value, "neutral"));

/** What the design draws in light with the 'DMS' and the 'neutral' tile, compiled once per version read. */
const compiled = shallowRef<{
  dms: DesignValues["light"];
  neutral: DesignValues["light"];
}>();
watch(
  () => snapshot.value?.version,
  async (version) => {
    if (version === undefined) return;
    const [dms, neutral] = await Promise.all(
      ([null, "neutral"] as const).map((palette) =>
        props.design.compile(patchOf({ kind: "neutral", palette })),
      ),
    );
    if (snapshot.value?.version !== version) return;
    compiled.value = dms &&
      neutral && { dms: dms.light, neutral: neutral.light };
  },
  { immediate: true },
);

const tiles = computed(() => {
  const drawn = compiled.value;
  const presets = neutralPalettes(props.palettes).filter(
    (palette) => palette.name !== "neutral",
  );
  return [
    {
      palette: null,
      label: t(`${K}.neutral_dms`),
      colours: DMS_SURFACES.map((name) => drawn?.dms[name]),
    },
    {
      palette: "neutral",
      label: "neutral",
      colours: THUMB_STEPS.map(
        (step) => drawn?.neutral[`--ui-color-neutral-${step}`],
      ),
    },
    ...presets.map((palette) => ({
      palette: palette.name,
      label: palette.name,
      colours: THUMB_STEPS.map((step) => palette.steps[step]),
    })),
  ];
});

const current = computed(
  () =>
    seedColor(document.value, "neutral") ??
    snapshot.value?.values.light["--ui-color-neutral-500"],
);
const text = ref(current.value ?? "");
watch(current, (value) => (text.value = value ?? ""));
</script>

<template>
  <section class="flex flex-col gap-2" data-dms-design-neutral>
    <div class="flex items-center gap-2">
      <h3 class="text-muted flex-1 text-xs font-medium">
        {{ t(`${K}.role_neutral`) }}
      </h3>
      <DesignColorField
        v-model="text"
        :value="current"
        :label="t(`${K}.role_color`, { role: t(`${K}.role_neutral`) })"
        :picker-label="
          t(`${K}.role_color_picker`, { role: t(`${K}.role_neutral`) })
        "
        :disabled="disabled"
        data-dms-design-role-color="neutral"
        @commit="design.applyRoleColor('neutral', $event)"
      />
    </div>
    <div class="grid grid-cols-5 gap-1.5">
      <UButton
        v-for="tile in tiles"
        :key="tile.palette ?? ''"
        color="neutral"
        variant="ghost"
        class="hover:bg-elevated focus-visible:ring-primary text-2xs flex flex-col items-center gap-1 rounded-md px-0 py-1.5 font-normal ring-1 outline-none focus-visible:ring-2 disabled:opacity-50"
        :class="
          tile.palette === ownNeutral
            ? 'bg-elevated ring-highlighted text-highlighted font-medium'
            : 'ring-default text-muted'
        "
        :aria-pressed="tile.palette === ownNeutral"
        :disabled="disabled"
        :data-dms-design-neutral-choice="tile.palette ?? 'dms'"
        @click="emit('change', { kind: 'neutral', palette: tile.palette })"
      >
        <span
          class="ring-default flex overflow-hidden rounded ring-1"
          aria-hidden="true"
        >
          <span
            v-for="(colour, index) in tile.colours"
            :key="index"
            class="h-4 w-1.5"
            :style="{ background: colour }"
          />
        </span>
        {{ tile.label }}
      </UButton>
    </div>
  </section>
</template>
