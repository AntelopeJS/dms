<script setup lang="ts">
import type { Slot } from "vue";
import { CARD_PANEL } from "../../build/atoms/card";
import { atomTheme } from "../../build/atoms/themeOverride";
import { atomMarker } from "../../build/atoms/marker";

import { safeTag, type SafeTag } from "../../build/utils/renderSafety";

interface Props {
  as?: SafeTag;
  padded?: boolean;
  variant?: "default" | "elevated";
  interactive?: boolean;
  selected?: boolean;
  /** Eyebrow title of the card head. */
  title?: string;
  /** Count shown next to the title, as a mono chip. */
  count?: number | string;
}

interface Slots {
  default?: () => ReturnType<Slot>;
  /** Replaces the head content (title and count). */
  header?: () => ReturnType<Slot>;
  /** Right-aligned head actions. */
  actions?: () => ReturnType<Slot>;
  /** Muted footer band. */
  footer?: () => ReturnType<Slot>;
}

const props = withDefaults(defineProps<Props>(), {
  as: "div",
  padded: true,
  variant: "default",
  interactive: false,
  selected: false,
  title: undefined,
  count: undefined,
});

const slots = defineSlots<Slots>();

const hasHead = computed(
  () => !!props.title || !!slots.header || !!slots.actions,
);
const isSectioned = computed(() => hasHead.value || !!slots.footer);

const theme = atomTheme("card", CARD_PANEL);
const ui = computed(() =>
  theme({
    elevated: props.variant === "elevated",
    interactive: props.interactive,
    selected: props.selected,
    sectioned: isSectioned.value,
    padded: props.padded,
  }),
);
</script>

<template>
  <component
    :is="safeTag(as, 'div')"
    :class="ui.root()"
    v-bind="atomMarker({ card: props.variant })"
  >
    <template v-if="isSectioned">
      <div v-if="hasHead" :class="ui.header()">
        <slot name="header">
          <!-- One line on wide screens; wraps on a phone, where the count
               and the actions leave it little room. -->
          <DmsEyebrowLabel
            as="span"
            tone="muted"
            truncate
            class="max-sm:whitespace-normal"
            :label="title"
          />
          <UBadge
            v-if="count !== undefined"
            :label="String(count)"
            color="neutral"
            size="sm"
            square
            class="font-label"
          />
        </slot>
        <!-- A header under 24rem (a phone, a narrow column) puts the actions
             on their own line under the title instead of squeezing it. -->
        <div
          v-if="slots.actions"
          class="ms-auto flex shrink-0 items-center gap-1 @max-sm:ms-0 @max-sm:basis-full @max-sm:flex-wrap"
        >
          <slot name="actions" />
        </div>
      </div>
      <div :class="ui.body()">
        <slot />
      </div>
      <div v-if="slots.footer" :class="ui.footer()">
        <slot name="footer" />
      </div>
    </template>
    <slot v-else />
  </component>
</template>
