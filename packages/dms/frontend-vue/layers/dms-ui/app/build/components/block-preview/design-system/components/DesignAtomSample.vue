<script setup lang="ts">
import { computed, ref } from "vue";
import type {
  RegistryVariant,
  SampleState,
} from "../../../../utils/designRegistry";
import DesignInputSample from "./DesignInputSample.vue";

/**
 * One variant of a public atom, drawn by the real component in the page's
 * theme, disabled or loading through its own props. A button or badge with
 * the `default` variant passes none, so it follows the `defaultVariants` the
 * Tuner writes. A button or badge id may end with a third part (`icon`, and for a
 * button `sizes`), a status id with its look (`live`, `outline`, `text`).
 */
const props = defineProps<{ sample: RegistryVariant; state?: SampleState }>();
const { t } = useI18n();
const s = (key: string): string => t(`dms.mockup.design_system.sample_${key}`);

type ButtonVariant = "solid" | "soft" | "subtle" | "outline" | "ghost" | "link";
const BUTTON_VARIANTS: readonly ButtonVariant[] = [
  "solid",
  "soft",
  "subtle",
  "outline",
  "ghost",
  "link",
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

const BUTTON_SIZES = ["xs", "sm", "md", "lg", "xl"] as const;
const STATUS_LOOKS = ["outline", "text"] as const;

const parts = computed(() => {
  const [color, variant, extra] = props.sample.variant.split("-");
  return {
    color: ROLES.find((candidate) => candidate === color) ?? "primary",
    variant: BUTTON_VARIANTS.find((candidate) => candidate === variant),
    isIconOnly: extra === "icon",
    hasSizes: extra === "sizes",
  };
});
const status = computed(() => {
  const [tone = "neutral", look] = props.sample.variant.split("-");
  return {
    tone,
    dot: look === "live" ? ("live" as const) : ("static" as const),
    variant: STATUS_LOOKS.find((candidate) => candidate === look),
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
  <div
    v-if="sample.atom === 'button' && parts.hasSizes"
    class="flex flex-wrap items-center gap-2"
  >
    <UButton
      v-for="size in BUTTON_SIZES"
      :key="size"
      :color="parts.color"
      :variant="parts.variant"
      :size="size"
      :label="s('button_neutral')"
      icon="i-ph-plus"
    />
  </div>
  <UButton
    v-else-if="sample.atom === 'button'"
    :color="parts.color"
    :variant="parts.variant"
    :label="parts.isIconOnly ? undefined : s('button_neutral')"
    :aria-label="parts.isIconOnly ? s('button_neutral') : undefined"
    icon="i-ph-plus"
    :disabled="isDisabled"
    :loading="state === 'loading'"
  />
  <UBadge
    v-else-if="sample.atom === 'badge'"
    :color="parts.color"
    :variant="parts.variant"
    :icon="parts.isIconOnly ? 'i-ph-star' : undefined"
    :label="t(`dms.mockup.design_system.role_${parts.color}`)"
  />
  <DmsStatusPill
    v-else-if="sample.atom === 'status'"
    :tone="status.tone"
    :dot="status.dot"
    :variant="status.variant"
    :label="t(`dms.mockup.design_system.role_${status.tone}`)"
  />
  <DesignInputSample
    v-else-if="sample.atom === 'input'"
    :variant="sample.variant"
    :state="state"
  />
  <DmsCardPanel
    v-else-if="sample.atom === 'card'"
    class="w-full"
    :variant="sample.variant === 'elevated' ? 'elevated' : 'default'"
    :title="s('card_title')"
  >
    <p class="text-muted text-sm">{{ s("card_body") }}</p>
  </DmsCardPanel>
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
