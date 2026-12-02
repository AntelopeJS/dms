<script setup lang="ts">
import { atomMarker } from "../../../../atoms/marker";
import { computed, ref } from "vue";
import type {
  RegistryVariant,
  SampleState,
} from "../../../../utils/designRegistry";

/**
 * One variant of a public atom, drawn by the real component in the page's
 * theme, disabled or loading through its own props. A button or badge with
 * the `default` variant passes none, so it follows the `defaultVariants` the
 * Tuner writes. The KPI card is the real `KpiCard` with a static value; the
 * table is `UTable`, the grid `TableView` draws, which needs a data source.
 */
const props = defineProps<{ sample: RegistryVariant; state?: SampleState }>();
const { t } = useI18n();
const s = (key: string): string => t(`dms.mockup.design_system.sample_${key}`);

type ButtonVariant = "solid" | "soft" | "subtle" | "outline" | "ghost";
const BUTTON_VARIANTS: readonly ButtonVariant[] = [
  "solid",
  "soft",
  "subtle",
  "outline",
  "ghost",
];

const ROLES = [
  "primary",
  "secondary",
  "success",
  "info",
  "warning",
  "error",
  "neutral",
] as const;

const parts = computed(() => {
  const [color, variant] = props.sample.variant.split("-");
  return {
    color: ROLES.find((candidate) => candidate === color) ?? "primary",
    variant: BUTTON_VARIANTS.find((candidate) => candidate === variant),
  };
});
const isDisabled = computed(() => props.state === "disabled");
const period = ref("30");
const periods = computed(() =>
  ["7", "30", "90"].map((value) => ({ value, label: s(`period_${value}`) })),
);
const tabs = computed(() =>
  ["all", "active", "late"].map((value) => ({
    value,
    label: s(`tab_${value}`),
  })),
);
const rows = computed(() => [
  { client: "Atelier Brun", total: "1 240 €" },
  { client: "Maison Lefèvre", total: "2 015 €" },
]);
</script>

<template>
  <UButton
    v-if="sample.atom === 'button'"
    v-bind="atomMarker({ button: sample.variant })"
    :color="parts.color"
    :variant="parts.variant"
    :label="s('button_neutral')"
    icon="i-ph-plus"
    :disabled="isDisabled"
    :loading="state === 'loading'"
  />
  <UBadge
    v-else-if="sample.atom === 'badge'"
    :color="parts.color"
    :variant="parts.variant"
    :label="t(`dms.mockup.design_system.role_${parts.color}`)"
  />
  <DmsStatusPill
    v-else-if="sample.atom === 'status'"
    :tone="sample.variant"
    dot="static"
    :label="t(`dms.mockup.design_system.role_${sample.variant}`)"
  />
  <UInput
    v-else-if="sample.atom === 'input'"
    v-bind="atomMarker({ input: sample.variant })"
    class="w-full"
    :icon="sample.variant === 'search' ? 'i-ph-magnifying-glass' : undefined"
    :placeholder="s('search')"
    :disabled="isDisabled"
  />
  <DmsCardPanel
    v-else-if="sample.atom === 'card'"
    class="w-full"
    :variant="sample.variant === 'elevated' ? 'elevated' : 'default'"
    :title="s('card_title')"
  >
    <p class="text-muted text-sm">{{ s("card_body") }}</p>
  </DmsCardPanel>
  <DmsKpiCard
    v-else-if="sample.atom === 'kpi'"
    class="w-full"
    page-id="design-system"
    component-id="design-sample-kpi"
    :title="s('kpi_title')"
    icon="i-ph-currency-eur"
    value-format="currency"
    :static-value="18420"
    :static-delta="0.12"
  />
  <UTabs
    v-else-if="sample.atom === 'tabs'"
    class="w-full"
    :items="tabs"
    :content="false"
    default-value="all"
  />
  <DmsSegmentedControl
    v-else-if="sample.atom === 'segmented'"
    v-model="period"
    :items="periods"
    size="sm"
    :aria-label="s('period')"
  />
  <UTable v-else-if="sample.atom === 'table'" class="w-full" :data="rows" />
</template>
