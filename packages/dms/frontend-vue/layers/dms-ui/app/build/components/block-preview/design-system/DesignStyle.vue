<script setup lang="ts">
import design from "virtual:dms-design";
import { computed } from "vue";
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
  STYLE_CHOICES,
  styleChoiceValue,
} from "../../../utils/designStyle";

/**
 * The Style section of the Design system's Simple level: a preset to start
 * from, which opens the Start screen and writes nothing itself, and the few
 * choices that give a design its look. Each choice shows what the design
 * holds, none highlighted for a value the control does not offer, and writes
 * one change when picked. The rows come from one list, so a control that
 * joins the section adds one entry to it.
 */
const props = defineProps<{
  /** The files of the design system, as the panel holds them. */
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

interface StyleRow {
  name: string;
  label: string;
  items: { label: string; value: string | number }[];
  current: string | number | undefined;
  pick: (value: string | number | undefined) => void;
}

function choiceRow(name: keyof typeof STYLE_CHOICES, label: string): StyleRow {
  const choice = STYLE_CHOICES[name];
  const values = design.settingChoices[choice.key];
  return {
    name,
    label,
    items: values.map((value) => ({
      label: t(`${K}.style_value_${value}`),
      value,
    })),
    current: styleChoiceValue(props.document, choice) ?? values[0],
    pick: (value) =>
      emit("change", {
        kind: "atom",
        atom: choice.atom,
        scope: "*",
        key: choice.key,
        value: String(value),
      }),
  };
}

const rows = computed((): StyleRow[] => [
  choiceRow("active", t(`${K}.style_active`)),
  {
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
  choiceRow("layout", t(`${K}.style_sidebar_layout`)),
  {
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
  choiceRow("seriesFill", t(`${K}.style_series_fill`)),
]);
</script>

<template>
  <section class="flex flex-col gap-3">
    <h3 :class="LABEL">{{ t(`${K}.style`) }}</h3>
    <div class="flex flex-col gap-1.5" data-dms-design-style-presets>
      <span :class="ROW_LABEL">{{ t(`${K}.style_preset`) }}</span>
      <div class="flex flex-wrap gap-1.5">
        <UButton
          v-for="preset in design.presets"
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
    <div
      v-for="row in rows"
      :key="row.name"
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
  </section>
</template>
