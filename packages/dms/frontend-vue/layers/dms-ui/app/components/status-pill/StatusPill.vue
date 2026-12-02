<script setup lang="ts">
import { type Slot, computed } from "vue";
import { STATUS_PILL } from "../../build/atoms/badge";
import { atomTheme } from "../../build/atoms/themeOverride";
import { atomMarker } from "../../build/atoms/marker";
import {
  DMS_TONE_OUTLINE,
  DMS_TONE_SOFT,
  DMS_TONE_TEXT,
  isDmsTone,
  uiColorVar,
} from "../../build/utils/tone";
import type { Tone } from "#dms-core/app/types/tone";

export type StatusPillDot = "none" | "static" | "live";
export type StatusPillSize = "sm" | "md";
export type StatusPillVariant = "soft" | "outline" | "text";

interface StatusPillProps {
  /**
   * Semantic tone, or any Nuxt UI color name (`--ui-<name>` must exist) for
   * statuses configured by the backend; unknown names get an inline tint.
   */
  tone?: Tone | (string & {});
  /** Visible text (the default slot overrides it). */
  label?: string;
  /**
   * Leading dot: `static`, `live` (glow + a pulsing halo, still under
   * `prefers-reduced-motion`) or `none`. Ignored when `icon` is set.
   */
  dot?: StatusPillDot;
  /** `md` 22px (v2 .status, table cells), `sm` 20px (tile corner). */
  size?: StatusPillSize;
  /** Mono label (v2 default); `false` uses the sans font. */
  mono?: boolean;
  /** Uppercase tracked label (module tile state). */
  uppercase?: boolean;
  /** Leading icon in place of the dot. */
  icon?: string;
  /**
   * `soft` tinted pill (default), `outline` hairline pill, `text` the colored
   * label alone (overview card state line).
   */
  variant?: StatusPillVariant;
}

interface StatusPillSlots {
  default?: () => ReturnType<Slot>;
}

const props = withDefaults(defineProps<StatusPillProps>(), {
  tone: "neutral",
  label: undefined,
  dot: "static",
  size: "md",
  mono: true,
  uppercase: false,
  icon: undefined,
  variant: "soft",
});
defineSlots<StatusPillSlots>();

const CUSTOM_TINT_PERCENT = 12;

const theme = atomTheme("badge", STATUS_PILL);

const isKnownTone = computed(() => isDmsTone(props.tone));

const toneClass = computed(() => {
  const tone = props.tone;
  if (!isDmsTone(tone)) return "";
  if (props.variant === "soft") return DMS_TONE_SOFT[tone];
  const text = props.variant === "text" && tone === "neutral";
  const color = text ? "text-dimmed" : DMS_TONE_TEXT[tone];
  return props.variant === "outline"
    ? `${color} ${DMS_TONE_OUTLINE[tone]}`
    : color;
});

const customStyle = computed(() => {
  const color = uiColorVar(props.tone);
  if (isKnownTone.value || !color) return undefined;
  return {
    color,
    backgroundColor:
      props.variant === "soft"
        ? `color-mix(in srgb, ${color} ${CUSTOM_TINT_PERCENT}%, transparent)`
        : undefined,
    borderColor:
      props.variant === "outline"
        ? `color-mix(in srgb, ${color} 35%, transparent)`
        : undefined,
  };
});

const ui = computed(() =>
  theme({
    variant: props.variant,
    size: props.size,
    mono: props.mono,
    uppercase: props.uppercase,
    live: props.dot === "live",
  }),
);
</script>

<template>
  <span
    :class="[ui.base(), toneClass]"
    :style="customStyle"
    v-bind="atomMarker({ badge: props.variant })"
  >
    <UIcon
      v-if="props.icon"
      :name="props.icon"
      :class="ui.leadingIcon()"
      :aria-hidden="true"
    />
    <span v-else-if="props.dot !== 'none'" :class="ui.dot()" aria-hidden="true">
      <span v-if="props.dot === 'live'" :class="ui.halo()" />
    </span>
    <span :class="ui.label()">
      <slot>{{ props.label }}</slot>
    </span>
  </span>
</template>
