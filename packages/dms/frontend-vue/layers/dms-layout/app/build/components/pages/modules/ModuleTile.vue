<script setup lang="ts">
import { tv } from "#dms-ui/app/entries/utils/tv";
import {
  DMS_CARD,
  atomMarker,
  atomTheme,
} from "#dms-ui/app/entries/utils/atoms";
import type { Slot } from "vue";
import { DmsLink } from "#dms/frontend-module";
import type { Tone } from "#dms-core/app/types/tone";
import type { StatusPillDot } from "#dms-ui/app/components/status-pill/StatusPill.vue";

/** The status pill of the tile's head. */
export interface ModuleTileStatus {
  tone: Tone;
  label: string;
  dot?: StatusPillDot;
}

interface ModuleTileProps {
  icon: string;
  title: string;
  description: string;
  /** The pill of the tile's head; a tile without one shows none. */
  status?: ModuleTileStatus;
  /** Where the tile leads; without it, the tile is a placeholder. */
  to?: string;
  /**
   * A tile with no link that still stands for a module running here (one
   * the store manages): drawn solid rather than dashed.
   */
  isSolid?: boolean;
}

interface ModuleTileSlots {
  /** Under the description (a live readout). */
  readout?: Slot;
  /** Under the description (an install command). */
  default?: Slot;
  /**
   * The footer band's content. The band wraps: a facts group (version,
   * source, category) kept whole, then actions pushed to the end with
   * `ms-auto`, which drop to a second line when both do not fit.
   */
  footer: Slot;
}

const props = withDefaults(defineProps<ModuleTileProps>(), {
  status: undefined,
  to: undefined,
  isSolid: false,
});
defineSlots<ModuleTileSlots>();

const theme = tv({
  slots: {
    root: "flex min-h-57 flex-col gap-3 overflow-hidden px-4 pt-4",
    footer:
      "text-dimmed -mx-4 mt-auto flex flex-wrap items-center gap-x-2 gap-y-1.5 border-t-thin border-(--ui-border-muted) ps-4 pe-3 font-label text-2xs font-medium",
  },
  variants: {
    isPlaceholder: {
      false: {
        root: "group text-inherit",
        footer: "bg-(--dms-bg-muted) py-2.25",
      },

      true: {
        root: "rounded-(--dms-radius-card) border-(length:--dms-card-border-width) border-dashed border-(--ui-border-accented)",
        footer: "py-1.75",
      },
    },
    isSolid: {
      true: {
        root: "border-solid",
        footer: "bg-(--dms-bg-muted) py-1.75",
      },
    },
  },
});

const ui = computed(() =>
  theme({ isPlaceholder: !props.to, isSolid: !props.to && props.isSolid }),
);
const cardUi = atomTheme("card", DMS_CARD);
const rootClass = computed(() =>
  props.to || props.isSolid
    ? cardUi({ interactive: !!props.to }).root({ class: ui.value.root() })
    : ui.value.root(),
);
</script>

<template>
  <component
    :is="props.to ? DmsLink : 'article'"
    :to="props.to"
    :aria-label="props.to ? undefined : props.title"
    :class="rootClass"
    v-bind="props.to || props.isSolid ? atomMarker({ card: 'default' }) : {}"
  >
    <div class="flex items-start justify-between gap-2.5">
      <DmsIconWell
        :icon="props.icon"
        :tone="props.to || props.isSolid ? undefined : 'muted'"
      />
      <DmsStatusPill
        v-if="props.status"
        :tone="props.status.tone"
        :dot="props.status.dot"
        :label="props.status.label"
        size="sm"
        uppercase
      />
    </div>

    <div class="text-highlighted truncate text-lg font-semibold tracking-tight">
      {{ props.title }}
    </div>
    <p class="text-muted -mt-1.5 line-clamp-2 text-sm leading-normal">
      {{ props.description }}
    </p>

    <slot name="readout" />

    <slot />

    <div :class="ui.footer()">
      <slot name="footer" />
    </div>
  </component>
</template>
