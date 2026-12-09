<script setup lang="ts">
import { computed, ref, shallowRef, watch } from "vue";
import type { DesignRoleColors } from "../../../composables/block-preview/useDesignRoleColors";
import type { DesignSystem } from "../../../composables/block-preview/useDesignSystem";
import type { DesignValues } from "../../../utils/designSystem";
import { patchOf } from "../../../utils/designSystemEdits";
import {
  type DesignPalette,
  neutralPalettes,
  ownRolePalette,
  roleSeed,
} from "../../../utils/designSystemView";
import DesignColorField from "./DesignColorField.vue";
import DesignShadeRamp from "./DesignShadeRamp.vue";

/**
 * The neutral role, which also draws the canvas, the sidebar, the borders
 * and the text: a colour to make it from, its chroma capped, its eleven
 * shades, always shown and each editable, with what they are based on, and
 * the tiles to pick from. 'DMS' gives the surfaces back to the DMS default; every
 * other tile is a palette, 'neutral' Tailwind's true grey. Each tile draws
 * what it applies: a palette its steps, 'DMS' and 'neutral' what the design
 * compiles to with them.
 */
const props = defineProps<{
  design: DesignSystem;
  colors: DesignRoleColors;
  palettes: readonly DesignPalette[];
  disabled: boolean;
}>();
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

const current = computed(() => props.colors.color("neutral"));
const edited = computed(() => props.colors.edited("neutral"));
const base = computed(() => {
  const seed = roleSeed(document.value, "neutral");
  if (seed) return "color" in seed ? seed.color : seed.palette;
  return ownNeutral.value ?? t(`${K}.neutral_dms`);
});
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
    <p class="text-dimmed text-2xs" data-dms-design-neutral-base>
      {{ t(`${K}.neutral_based`, { base }) }}
      <template v-if="edited.length > 0">
        · {{ t(`${K}.neutral_edited`) }}
      </template>
    </p>
    <DesignShadeRamp
      role="neutral"
      :shades="colors.shades('neutral')"
      :edited="edited"
      :disabled="disabled"
      @shade="(step, hex) => colors.setShade('neutral', step, hex)"
      @reset="colors.reset('neutral')"
    />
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
        @click="colors.pick({ kind: 'neutral', palette: tile.palette })"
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
