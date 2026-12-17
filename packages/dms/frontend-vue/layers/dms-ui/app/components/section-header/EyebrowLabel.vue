<script setup lang="ts">
import { type Slot, computed } from "vue";
import { tv } from "../../build/utils/tv";
import {
  keepHyphenatedWords,
  LABEL_MARKER_CLASS,
} from "../../build/utils/eyebrow";
import { safeTag, type SafeTag } from "../../build/utils/renderSafety";

export type EyebrowTone = "dimmed" | "muted" | "primary" | "error";
export type EyebrowSize = "xs" | "sm";

interface EyebrowProps {
  /** Element to render (`p`, `span`, `h3`, `dt`…). */
  as?: SafeTag;
  /** Text (the default slot overrides it). */
  label?: string;
  /**
   * `dimmed` (v2 .eyebrow default), `muted` (card heads), `primary` (stage
   * kicker), `error` (danger zone).
   */
  tone?: EyebrowTone;
  /** `sm` 10.5px (v2 --text-2xs), `xs` 9.5px (dense meta labels). */
  size?: EyebrowSize;
  /** Single line with an ellipsis. */
  truncate?: boolean;
}

interface EyebrowSlots {
  default?: () => ReturnType<Slot>;
}

const props = withDefaults(defineProps<EyebrowProps>(), {
  as: "p",
  label: undefined,
  tone: "dimmed",
  size: "sm",
  truncate: false,
});
defineSlots<EyebrowSlots>();

const theme = tv({
  base: `${LABEL_MARKER_CLASS} font-label font-semibold tracking-widest uppercase`,
  variants: {
    tone: {
      dimmed: "text-dimmed",
      muted: "text-muted",
      primary: "text-primary",
      error: "text-error",
    },
    size: {
      xs: "text-3xs leading-tight",
      sm: "text-2xs leading-tight",
    },
    truncate: {
      true: "truncate",
    },
  },
});

const text = computed(() =>
  props.label === undefined ? undefined : keepHyphenatedWords(props.label),
);

const classes = computed(() =>
  theme({ tone: props.tone, size: props.size, truncate: props.truncate }),
);
</script>

<template>
  <component :is="safeTag(props.as, 'p')" :class="classes">
    <slot>{{ text }}</slot>
  </component>
</template>
