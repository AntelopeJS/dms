<script setup lang="ts">
import type { Slot } from "vue";

import DmsEyebrowLabel from "../section-header/EyebrowLabel.vue";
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

const BODY_PADDING = "p-[18px] sm:p-5";

const tag = computed(() => safeTag(props.as, "div"));

const hasHead = computed(
  () => !!props.title || !!slots.header || !!slots.actions,
);
const isSectioned = computed(() => hasHead.value || !!slots.footer);

const cardClass = computed(() => [
  "dms-card",
  props.variant === "elevated" && "dms-card--elevated",
  props.interactive && "dms-card--interactive",
  props.selected && "dms-card--selected",

  isSectioned.value && "flex flex-col overflow-clip",
  props.padded && !isSectioned.value && BODY_PADDING,
]);
</script>

<template>
  <component :is="tag" :class="cardClass">
    <template v-if="isSectioned">
      <div
        v-if="hasHead"
        class="border-default @container flex min-h-12 flex-wrap items-center gap-x-2.5 gap-y-1.5 border-b py-2 ps-[18px] pe-4"
      >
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
            class="font-mono"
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
      <div class="min-w-0 flex-1" :class="padded && BODY_PADDING">
        <slot />
      </div>
      <div
        v-if="slots.footer"
        class="border-default flex items-center gap-2 border-t bg-(--dms-bg-muted) px-4 py-2.5"
      >
        <slot name="footer" />
      </div>
    </template>
    <slot v-else />
  </component>
</template>
