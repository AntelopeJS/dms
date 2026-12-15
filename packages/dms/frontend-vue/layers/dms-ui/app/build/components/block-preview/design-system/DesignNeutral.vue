<script setup lang="ts">
import { computed, shallowRef, watch } from "vue";
import type { DesignRoleColors } from "../../../composables/block-preview/useDesignRoleColors";
import type { DesignSystem } from "../../../composables/block-preview/useDesignSystem";
import type { DesignValues } from "../../../utils/designSystem";
import { patchOf } from "../../../utils/designSystemEdits";
import {
  type DesignPalette,
  neutralPalettes,
  neutralPreset,
} from "../../../utils/designSystemView";
import DesignRoleRow from "./DesignRoleRow.vue";

/**
 * The neutral role, which also draws the canvas, the sidebar, the borders
 * and the text, as a row like the other roles': its colour, to make it from
 * with its chroma capped, its name and the preset it stands on, and, opened,
 * its eleven shades, each editable, and the tiles to pick from. 'DMS' gives
 * the surfaces back to the DMS default; every other tile is a palette,
 * 'neutral' Tailwind's true grey. Each tile draws what it applies: a palette
 * its steps, 'DMS' and 'neutral' what the design compiles to with them. A
 * preset whose shades were edited by hand stays the one outlined.
 */
const props = defineProps<{
  design: DesignSystem;
  colors: DesignRoleColors;
  palettes: readonly DesignPalette[];
  disabled: boolean;
}>();
const isOpen = defineModel<boolean>("open", { required: true });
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
const preset = computed(() => neutralPreset(document.value));
/** The tile of the preset in use: null for 'DMS', no tile for a colour typed in. */
const selected = computed(() => {
  const { value } = preset;
  if (value.kind === "color") return undefined;
  return value.kind === "dms" ? null : value.name;
});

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

const edited = computed(() => props.colors.edited("neutral"));
const summary = computed(() => {
  const { value } = preset;
  const name =
    value.kind === "dms"
      ? t(`${K}.neutral_dms`)
      : value.kind === "color"
        ? t(`${K}.neutral_custom`)
        : value.name;
  return edited.value.length > 0
    ? `${name} · ${t(`${K}.neutral_edited`)}`
    : name;
});
</script>

<template>
  <DesignRoleRow
    v-model:open="isOpen"
    role="neutral"
    :label="t(`${K}.role_neutral`)"
    :summary="summary"
    :palette="snapshot?.colors.neutral"
    :palettes="palettes"
    :color="colors.color('neutral')"
    :shades="colors.shades('neutral')"
    :edited="edited"
    :disabled="disabled"
    data-dms-design-neutral
    @color="design.applyRoleColor('neutral', $event)"
    @shade="(step, hex) => colors.setShade('neutral', step, hex)"
    @reset="colors.reset('neutral')"
  >
    <template #choices>
      <div class="grid grid-cols-5 gap-1.5">
        <UButton
          v-for="tile in tiles"
          :key="tile.palette ?? ''"
          color="neutral"
          variant="ghost"
          class="hover:bg-elevated focus-visible:ring-primary text-2xs flex flex-col items-center gap-1 rounded-md px-0 py-1.5 font-normal ring-1 outline-none focus-visible:ring-2 disabled:opacity-50"
          :class="
            tile.palette === selected
              ? 'bg-elevated ring-highlighted text-highlighted font-medium'
              : 'ring-default text-muted'
          "
          :aria-pressed="tile.palette === selected"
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
    </template>
  </DesignRoleRow>
</template>
