<script setup lang="ts">
import { tv } from "../../utils/tv";
import { EYEBROW_CLASS } from "../../utils/eyebrow";
import { computed } from "vue";

interface Props {
  state?: "hidden" | "readonly" | "limited" | "partial" | null;
  /** Badge text, e.g. "Hidden for Support". */
  label?: string;
  /** Tooltip of the badge, e.g. the withheld actions. */
  detail?: string;
  /**
   * Keep the wrapper elements (as `display: contents`) while there is no
   * state, so a state change only restyles the wrapper and never remounts the
   * slot content. Needed whenever the state can change under live content: a
   * remount loses the content's state and refetches it, and remounting a
   * component with an async setup while the page's Suspense waits for the
   * next page made Vue mount it under a detached placeholder (`insertBefore`
   * on a null parent).
   */
  persistent?: boolean;
}

const props = withDefaults(defineProps<Props>(), {
  state: null,
  label: "",
  detail: undefined,
  persistent: false,
});

const veil = tv({
  slots: {
    root: "relative isolate min-w-0",
    veil: "pointer-events-auto absolute inset-0 z-10 rounded-[inherit]",
    badge: [
      "absolute z-20 inline-flex h-6 items-center gap-1.5 rounded-pill border-thin px-2.5 whitespace-nowrap backdrop-blur-(--dms-blur-badge)",
      EYEBROW_CLASS,
    ],
    icon: "size-3.25 shrink-0",
  },
  variants: {
    hidden: {
      true: {
        root: "overflow-hidden rounded-(--dms-radius-card)",
        veil: "backdrop-blur-(--dms-blur-veil) bg-(image:--dms-veil-hidden-image)",
        badge:
          "text-error top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 border-(--dms-error-line) bg-(--dms-error-tint)",
      },
      false: {
        badge:
          "text-warning -top-3 right-4 border-(--dms-warning-line) bg-default bg-(image:--dms-wash-warning-image)",
      },
    },

    partial: {
      true: {
        root: "rounded-(--dms-radius-card)",
        veil: "pointer-events-none bg-(image:--dms-veil-partial-image)",
      },
    },
  },
});

const isHidden = computed(() => props.state === "hidden");
const isPartial = computed(() => props.state === "partial");
const ui = computed(() =>
  veil({ hidden: isHidden.value, partial: isPartial.value }),
);
const rootClass = computed(() => (props.state ? ui.value.root() : "contents"));
</script>

<template>
  <slot v-if="!props.state && !props.persistent" />
  <!-- The slot keeps the same place in the tree whatever the state: a change
       only restyles the wrapper and adds or drops the veil and badge. -->
  <div
    v-else
    :class="rootClass"
    :data-permission-veil="props.state || undefined"
  >
    <div
      :inert="isHidden || undefined"
      :aria-hidden="isHidden || undefined"
      class="contents"
    >
      <slot />
    </div>
    <div v-if="isHidden || isPartial" :class="ui.veil()" />
    <UTooltip v-if="props.state" :text="props.detail" :disabled="!props.detail">
      <span
        :class="ui.badge()"
        role="status"
        :tabindex="props.detail ? 0 : undefined"
      >
        <UIcon
          :name="isHidden || isPartial ? 'i-ph-lock-simple' : 'i-ph-eye'"
          :class="ui.icon()"
        />
        {{ props.label }}
      </span>
    </UTooltip>
  </div>
</template>
