<script setup lang="ts">
import type { ChoiceKey, ComponentAtomName } from "@antelopejs/dms-design";
import dmsSettings from "virtual:dms-design/settings";
import { computed } from "vue";
import {
  componentSettings,
  shadowStyleOf,
} from "../../../utils/designComponents";
import type { DesignStart } from "../../../utils/designImport";
import type { DesignDocument } from "../../../utils/designSystem";
import type { DesignChange } from "../../../utils/designSystemEdits";
import {
  BORDER_WIDTH_PATH,
  BORDER_WIDTHS,
  borderWidth,
  leftoverSidebarTokens,
  SIDEBAR_SCHEMES,
  sidebarScheme,
} from "../../../utils/designStyle";
import DesignShadow from "./DesignShadow.vue";

/**
 * The Style section of the Design system's Simple level: a preset to start
 * from, which opens the Start screen and writes nothing itself, and the few
 * choices that give a design its look. Each choice shows what the design
 * holds, none highlighted for a value the control does not offer, and writes
 * one change when picked.
 */
const props = defineProps<{
  document: DesignDocument | undefined;
  disabled: boolean;
}>();
const emit = defineEmits<{
  start: [start: DesignStart];
  change: [change: DesignChange];
}>();
const { t } = useI18n();
const K = "dms.mockup.design_system";
const LABEL = "text-muted mb-1.5 text-xs font-medium";
const ROW_LABEL = "text-muted text-xs font-medium";

interface ChoiceRow {
  kind: "choice";
  name: string;
  label: string;
  items: { label: string; value: string | number }[];
  current: string | number | undefined;
  pick: (value: string | number | undefined) => void;
}

interface ShadowRow {
  kind: "shadow";
  name: string;
}

type StyleRow = ChoiceRow | ShadowRow;

function choiceRow(
  atom: ComponentAtomName,
  key: ChoiceKey,
  label: string,
): ChoiceRow {
  const values = dmsSettings.settingChoices[key];
  return {
    kind: "choice",
    name: key,
    label,
    items: values.map((value) => ({
      label: t(`${K}.style_value_${value}`),
      value,
    })),
    current: componentSettings(props.document)[atom]?.["*"]?.[key] ?? values[0],
    pick: (value) =>
      emit("change", {
        kind: "atom",
        atom,
        scope: "*",
        key,
        value: String(value),
      }),
  };
}

const rows = computed((): StyleRow[] => [
  choiceRow("nav", "active", t(`${K}.style_active`)),
  {
    kind: "choice",
    name: "sidebar-scheme",
    label: t(`${K}.style_sidebar_scheme`),
    items: SIDEBAR_SCHEMES.map((scheme) => ({
      label: t(`${K}.style_scheme_${scheme}`),
      value: scheme,
    })),
    current: sidebarScheme(props.document),
    pick: (value) => {
      const scheme = SIDEBAR_SCHEMES.find((each) => each === value);
      if (scheme === undefined) return;
      emit("change", {
        kind: "sidebar-scheme",
        scheme,
        leftover: leftoverSidebarTokens(props.document),
      });
    },
  },
  choiceRow("sidebar", "layout", t(`${K}.style_sidebar_layout`)),
  {
    kind: "choice",
    name: "borders",
    label: t(`${K}.style_borders`),
    items: BORDER_WIDTHS.map((width) => ({
      label: t(`${K}.style_border_width`, { width }),
      value: width,
    })),
    current: borderWidth(props.document),
    pick: (value) => {
      const width = BORDER_WIDTHS.find((each) => each === value);
      if (width === undefined) return;
      emit("change", {
        kind: "token",
        file: "base",
        path: BORDER_WIDTH_PATH,
        type: "dimension",
        value: width === 1 ? null : { value: width, unit: "px" },
      });
    },
  },
  { kind: "shadow", name: "shadow" },
  choiceRow("iconWell", "corners", t(`${K}.style_icon_wells`)),
  choiceRow("chart", "seriesFill", t(`${K}.style_series_fill`)),
]);
</script>

<template>
  <section class="flex flex-col gap-3">
    <h3 :class="LABEL">{{ t(`${K}.style`) }}</h3>
    <div class="flex flex-col gap-1.5" data-dms-design-style-presets>
      <span :class="ROW_LABEL">{{ t(`${K}.style_preset`) }}</span>
      <div class="flex flex-wrap gap-1.5">
        <UButton
          v-for="preset in dmsSettings.presets"
          :key="preset"
          color="neutral"
          variant="outline"
          size="xs"
          :label="t(`${K}.start_preset_${preset}`)"
          :disabled="disabled"
          :data-dms-design-style-preset="preset"
          @click="emit('start', { kind: 'preset', preset })"
        />
      </div>
      <p class="text-dimmed text-xs">{{ t(`${K}.style_preset_hint`) }}</p>
    </div>
    <template v-for="row in rows" :key="row.name">
      <DesignShadow
        v-if="row.kind === 'shadow'"
        :data-dms-design-style="row.name"
        data-dms-design-shadows
        :current="shadowStyleOf(document)"
        :disabled="disabled"
        @commit="emit('change', $event)"
      />
      <div
        v-else
        class="flex flex-col gap-1.5"
        :data-dms-design-style="row.name"
      >
        <span :class="ROW_LABEL">{{ row.label }}</span>
        <DmsSegmentedControl
          :model-value="row.current"
          :items="row.items"
          size="xs"
          overflow="wrap"
          :disabled="disabled"
          :aria-label="row.label"
          @update:model-value="row.pick"
        />
      </div>
    </template>
  </section>
</template>
