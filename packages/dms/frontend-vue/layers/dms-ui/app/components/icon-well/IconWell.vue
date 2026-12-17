<script setup lang="ts">
import { type Slot, computed } from "vue";
import { tv } from "../../build/utils/tv";
import { DMS_TONE_WELL } from "../../build/utils/tone";
import type { Tone } from "#dms-core/app/types/tone";

export type IconWellSize = "2xs" | "xs" | "sm" | "md" | "lg" | "xl" | "2xl";
/**
 * The semantic tones plus `muted`, the quiet v2 .cs-rowicon (muted surface,
 * default border) used for settings rows and read notifications.
 */
export type IconWellTone = Tone | "muted";

interface IconWellProps {
  /** Iconify name (`i-ph-…`). Omit it to fill the well with the default slot. */
  icon?: string;
  /**
   * Tint, icon color and inset line. `neutral` is the raised v2 empty-state
   * well, `muted` the quiet row icon.
   */
  tone?: IconWellTone;
  /**
   * Tile size: `2xs` 28px (compact banner), `xs` 30px (matrix row, recent
   * module), `sm` 32px (status strip, list action), `md` 34px (settings row),
   * `lg` 36px (v2 default: modal header, nav card, empty state), `xl` 40px
   * (stat card, banner), `2xl` 44px (table empty state).
   */
  size?: IconWellSize;
  /** Accessible label; without one the well is decorative (`aria-hidden`). */
  label?: string;
}

interface IconWellSlots {
  /** Replaces the icon (initials, a glyph, a spinner…). */
  default?: () => ReturnType<Slot>;
}

const props = withDefaults(defineProps<IconWellProps>(), {
  icon: undefined,
  tone: "primary",
  size: "lg",
  label: undefined,
});
defineSlots<IconWellSlots>();

const theme = tv({
  slots: {
    root: "grid shrink-0 place-items-center ring ring-inset",
    icon: "shrink-0",
  },
  variants: {
    size: {
      "2xs": {
        root: "size-7 rounded-(--dms-icon-well-radius-sm)",
        icon: "size-3.75",
      },
      xs: {
        root: "size-7.5 rounded-(--dms-icon-well-radius-sm)",
        icon: "size-4",
      },
      sm: {
        root: "size-8 rounded-(--dms-icon-well-radius-sm)",
        icon: "size-4",
      },
      md: {
        root: "size-8.5 rounded-(--dms-icon-well-radius-sm)",
        icon: "size-4.5",
      },
      lg: {
        root: "size-9 rounded-(--dms-icon-well-radius)",
        icon: "size-4.75",
      },
      xl: {
        root: "size-10 rounded-(--dms-icon-well-radius)",
        icon: "size-4.75",
      },
      "2xl": {
        root: "size-11 rounded-(--dms-icon-well-radius)",
        icon: "size-5.5",
      },
    },
  },
});

const ui = computed(() => theme({ size: props.size }));
const MUTED_WELL = "bg-(--dms-bg-muted) text-muted ring-(--ui-border)";

const toneClass = computed(() =>
  props.tone === "muted" ? MUTED_WELL : DMS_TONE_WELL[props.tone],
);
</script>

<template>
  <span
    :class="[ui.root(), toneClass]"
    :role="props.label ? 'img' : undefined"
    :aria-label="props.label"
    :aria-hidden="props.label ? undefined : 'true'"
  >
    <slot>
      <UIcon v-if="props.icon" :name="props.icon" :class="ui.icon()" />
    </slot>
  </span>
</template>
