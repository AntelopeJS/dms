<script setup lang="ts">
import {
  computed,
  onBeforeUnmount,
  onMounted,
  ref,
  useTemplateRef,
  watch,
} from "vue";
import type { ContrastFinding } from "../../../utils/designHealth";
import {
  type DesignRole,
  type DesignScheme,
  type DesignValues,
  PALETTE_STEPS,
} from "../../../utils/designSystem";
import { onFill } from "../../../utils/designSystemView";
import { scrollWithin } from "../../../utils/scrollWithin";

const FOCUS_MS = 1600;

/**
 * A colour role on the board: its colour with the palette it points at, the
 * palette's eleven steps, and the "Aa" its solid buttons draw, ink on fill,
 * with their contrast. A role whose text reads below AA carries the Health
 * mark, its lowest contrast, which opens the Health panel; a "Go to" of the
 * panel brings the card into view and rings it.
 */
const props = defineProps<{
  role: DesignRole;
  palette: string | undefined;
  values: DesignValues;
  scheme: DesignScheme;
  findings: readonly ContrastFinding[];
  /** Moves on each "Go to" that leads to this card. */
  focusedAt: number | undefined;
}>();
const emit = defineEmits<{ health: [] }>();
const { t } = useI18n();
const card = useTemplateRef<HTMLElement>("card");
const isFocused = ref(false);
let unfocus: ReturnType<typeof setTimeout> | undefined;

function bringIntoView(): void {
  if (card.value)
    scrollWithin(card.value, { block: "nearest", behavior: "smooth" });
  isFocused.value = true;
  clearTimeout(unfocus);
  unfocus = setTimeout(() => (isFocused.value = false), FOCUS_MS);
}

watch(
  () => props.focusedAt,
  (at) => {
    if (at !== undefined) bringIntoView();
  },
);
onMounted(() => {
  if (props.focusedAt !== undefined) bringIntoView();
});
onBeforeUnmount(() => clearTimeout(unfocus));

const worst = computed(() =>
  props.findings.reduce<ContrastFinding | undefined>(
    (lowest, finding) =>
      lowest && lowest.ratio <= finding.ratio ? lowest : finding,
    undefined,
  ),
);
const markText = computed(() =>
  t("dms.mockup.design_system.health_mark", {
    count: props.findings.length,
    ratio: worst.value?.ratio ?? "",
  }),
);

const colourVariable = computed(() => `--ui-color-${props.role}-500`);
const colour = computed(() => {
  const values = props.values[props.scheme];
  return Object.hasOwn(values, colourVariable.value)
    ? values[colourVariable.value]
    : undefined;
});
const HEX_CHANNELS = /^#([\da-f]{2})([\da-f]{2})([\da-f]{2})$/i;
const WEIGHTS = [0.2126, 0.7152, 0.0722];

/** The WCAG 2 relative luminance of a `#rrggbb` colour, or undefined for another syntax. */
function luminanceOf(hex: string): number | undefined {
  const match = HEX_CHANNELS.exec(hex);
  if (!match) return undefined;
  return match.slice(1).reduce((sum, pair, at) => {
    const unit = Number.parseInt(pair, 16) / 255;
    const linear =
      unit <= 0.04045 ? unit / 12.92 : ((unit + 0.055) / 1.055) ** 2.4;
    return sum + (WEIGHTS[at] ?? 0) * linear;
  }, 0);
}

const isLightText = computed(() => {
  const value = colour.value;
  if (value === undefined) return true;
  const luminance = luminanceOf(value);
  if (luminance === undefined) return true;
  const againstWhite = Math.floor((1.05 / (luminance + 0.05)) * 100) / 100;
  const againstBlack = Math.floor(((luminance + 0.05) / 0.05) * 100) / 100;
  return againstWhite >= againstBlack;
});
const label = computed(() => onFill(props.values, props.role, props.scheme));
const labelText = computed(() =>
  label.value
    ? t("dms.mockup.design_system.on_fill", { ratio: label.value.ratio })
    : "",
);
</script>

<template>
  <div
    ref="card"
    class="overflow-hidden rounded-[calc(var(--ui-radius)*3)] transition-shadow"
    :class="isFocused ? 'ring-inverted ring-2' : 'ring-default ring-1'"
    :data-dms-design-role-card="role"
    :data-dms-design-focused="isFocused || undefined"
  >
    <div
      class="flex h-20 flex-col justify-between p-3 transition-colors duration-300"
      :class="isLightText ? 'text-on-media-overlay' : 'text-media-overlay'"
      :style="{ background: `var(${colourVariable})` }"
    >
      <div class="flex items-center justify-between gap-2">
        <span class="min-w-0 truncate text-sm font-semibold">
          {{ t(`dms.mockup.design_system.role_${role}`) }}
        </span>
        <UTooltip
          v-if="worst"
          :text="markText"
          :content="{ 'data-dms-chrome': '' }"
        >
          <UButton
            color="neutral"
            variant="ghost"
            size="xs"
            :icon="
              worst.severity === 'error' ? 'i-ph-x-circle' : 'i-ph-warning'
            "
            class="bg-default text-highlighted text-2xs hover:bg-default ms-auto h-5 shrink-0 gap-1 rounded-md px-1.5 leading-none outline-offset-2 focus-visible:outline-2 focus-visible:outline-current"
            :ui="{
              leadingIcon:
                worst.severity === 'error'
                  ? 'size-3.5 text-error'
                  : 'size-3.5 text-warning',
            }"
            :aria-label="markText"
            :data-dms-design-health-mark="worst.ratio"
            @click="emit('health')"
          >
            {{ t("dms.mockup.design_system.ratio", { ratio: worst.ratio }) }}
          </UButton>
        </UTooltip>
        <UTooltip
          v-if="label"
          :text="labelText"
          :content="{ 'data-dms-chrome': '' }"
        >
          <UButton
            color="neutral"
            variant="ghost"
            size="xs"
            label="Aa"
            class="text-2xs ring-media-overlay/10 h-5 shrink-0 rounded-md px-1.5 leading-none ring-1 outline-offset-2 focus-visible:outline-2 focus-visible:outline-current"
            :style="{ background: label.fill, color: label.ink }"
            :aria-label="labelText"
            :data-dms-design-on-fill="label.ratio"
          />
        </UTooltip>
      </div>
      <p class="min-w-0 truncate text-xs opacity-85">
        {{ palette }}
        <span class="font-mono">· {{ colour }}</span>
      </p>
    </div>
    <div class="flex h-6" aria-hidden="true">
      <span
        v-for="step in PALETTE_STEPS"
        :key="step"
        class="flex-1 transition-colors duration-300"
        :style="{ background: `var(--ui-color-${role}-${step})` }"
      />
    </div>
  </div>
</template>
