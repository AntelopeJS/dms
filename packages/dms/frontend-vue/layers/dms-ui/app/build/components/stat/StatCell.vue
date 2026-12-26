<script setup lang="ts">
import { type Slot, computed } from "vue";
import type { IconWellTone } from "../../../components/icon-well/IconWell.vue";
import { DMS_TONE_TEXT } from "../../utils/tone";
import { DMS_CARD } from "../../atoms/card";
import { atomTheme } from "../../atoms/themeOverride";
import { atomMarker } from "../../atoms/marker";
import type { Tone } from "#dms-core/app/types/tone";

export type StatCellSize = "md" | "sm";

interface StatCellProps {
  /** Mono label above the value; drawn as a skeleton in `placeholder`. */
  eyebrow?: string;
  /** The figure or the short state; the `#value` slot replaces it. */
  value?: string | number;
  /** Icon of the well; the cell has no well without one. */
  icon?: string;
  tone?: IconWellTone;
  /**
   * The line under the value; a longer one wraps to a second line before its
   * ellipsis, the row taking the height of its tallest cell.
   */
  detail?: string;
  /** Tone of the detail line (`neutral` = muted text). */
  detailTone?: Tone;
  /** Route, `#anchor` or URL the whole cell links to. */
  to?: string;
  size?: StatCellSize;
  /** The value is loading: well and value turn to skeletons, labels stay. */
  loading?: boolean;
  /** Nothing is known yet: every line is a skeleton at its loaded box. */
  placeholder?: boolean;
  /** A refetch runs: the value stays, faded. */
  refreshing?: boolean;
  /**
   * `md` only. Under 28rem of the enclosing `@container` (two cards side by
   * side on a phone) the well goes on top of the lines.
   */
  stack?: boolean;
}

interface StatCellSlots {
  /** Replaces the value (a figure split from its unit). */
  value?: () => ReturnType<Slot>;
  /** `md` only: the right-hand column (trend, sparkline). */
  aside?: () => ReturnType<Slot>;
  /** `md` only: replaces the value and the detail (a failed load). */
  status?: () => ReturnType<Slot>;
}

const props = withDefaults(defineProps<StatCellProps>(), {
  eyebrow: "",
  value: undefined,
  icon: undefined,
  tone: "primary",
  detail: undefined,
  detailTone: "neutral",
  to: undefined,
  size: "md",
  loading: false,
  placeholder: false,
  refreshing: false,
  stack: false,
});

defineSlots<StatCellSlots>();

const MD_CELL = "flex items-center gap-3.5 px-4 py-3.5";
const MD_STACK = "@max-md:flex-col @max-md:items-start @max-md:gap-2.5";
const SM_CELL = "flex min-w-0 items-start gap-3 px-4 py-3.5";

const isMd = computed(() => props.size === "md");
const cardUi = atomTheme("card", DMS_CARD);
const cellClass = computed(() => {
  if (!isMd.value) {
    return [SM_CELL, props.to && "hover:bg-elevated transition-colors"];
  }
  return cardUi({ interactive: !!props.to }).root({
    class: [MD_CELL, props.stack && MD_STACK],
  });
});
const detailClass = computed(() => DMS_TONE_TEXT[props.detailTone]);

const { t } = useI18n();
</script>

<template>
  <component
    :is="props.to ? 'DmsAutoLink' : 'div'"
    :to="props.to"
    :class="[cellClass, $slots.status && 'flex-wrap']"
    v-bind="isMd ? atomMarker({ card: 'default' }) : {}"
  >
    <template v-if="isMd">
      <USkeleton
        v-if="props.placeholder || (props.loading && props.icon)"
        :aria-label="t('dms.a11y.loading')"
        class="size-10 shrink-0 rounded-(--dms-icon-well-radius)"
      />
      <DmsIconWell
        v-else-if="props.icon"
        :icon="props.icon"
        :tone="props.tone"
        size="xl"
      />
      <!-- A placeholder keeps the loaded lines' boxes (eyebrow 13px, value
           24px, detail 16px), so the card keeps its height when it lands. -->
      <div v-if="props.placeholder" class="grid flex-1 gap-0.75">
        <USkeleton
          :aria-label="t('dms.a11y.loading')"
          class="my-0.5 h-2.5 w-20"
        />
        <USkeleton
          :aria-label="t('dms.a11y.loading')"
          class="my-px h-5.5 w-10"
        />
        <USkeleton
          :aria-label="t('dms.a11y.loading')"
          class="my-0.5 h-3 w-24"
        />
      </div>
      <!-- With a status, a cell too narrow for its line and button puts the
           lines under the well. -->
      <div
        v-else
        class="grid min-w-0 flex-1 gap-0.75"
        :class="$slots.status && 'basis-36'"
      >
        <DmsEyebrowLabel tone="muted" :label="props.eyebrow" />
        <USkeleton
          v-if="props.loading"
          :aria-label="t('dms.a11y.loading')"
          class="h-5.5 w-16"
        />
        <slot v-else-if="$slots.status" name="status" />
        <p
          v-else
          class="text-highlighted font-data text-xl leading-none font-semibold tracking-tight tabular-nums transition-opacity"
          :class="props.refreshing && 'opacity-55'"
        >
          <slot name="value">{{ props.value }}</slot>
        </p>
        <p
          v-if="props.detail && !props.loading && !$slots.status"
          class="line-clamp-2 text-xs [overflow-wrap:anywhere]"
          :class="detailClass"
        >
          {{ props.detail }}
        </p>
      </div>
      <slot name="aside" />
    </template>

    <template v-else>
      <USkeleton
        v-if="props.placeholder || (props.loading && props.icon)"
        :aria-label="t('dms.a11y.loading')"
        class="size-8 shrink-0 rounded-(--dms-icon-well-radius-sm)"
      />
      <DmsIconWell
        v-else-if="props.icon"
        :icon="props.icon"
        :tone="props.tone"
        size="sm"
      />
      <!-- Each placeholder line keeps the loaded line's box (eyebrow 11px,
           value 19px, detail 16px), so the group keeps its height. -->
      <div v-if="props.placeholder" class="grid flex-1 gap-0.5">
        <USkeleton
          :aria-label="t('dms.a11y.loading')"
          class="my-px h-2.25 w-16"
        />
        <USkeleton
          :aria-label="t('dms.a11y.loading')"
          class="my-0.75 h-3.5 w-24"
        />
        <USkeleton
          :aria-label="t('dms.a11y.loading')"
          class="my-0.5 h-3 w-20"
        />
      </div>
      <span v-else class="grid min-w-0 gap-0.5">
        <DmsEyebrowLabel as="span" size="xs" :label="props.eyebrow" />
        <USkeleton
          v-if="props.loading"
          :aria-label="t('dms.a11y.loading')"
          class="my-0.5 h-3.5 w-24"
        />
        <b
          v-else
          class="text-highlighted font-data text-sm leading-snug font-semibold whitespace-nowrap tabular-nums transition-opacity"
          :class="props.refreshing && 'opacity-55'"
        >
          <slot name="value">{{ props.value }}</slot>
        </b>
        <template v-if="props.detail">
          <USkeleton
            v-if="props.loading"
            :aria-label="t('dms.a11y.loading')"
            class="h-3 w-20"
          />
          <small
            v-else
            class="line-clamp-2 text-xs [overflow-wrap:anywhere]"
            :class="detailClass"
          >
            {{ props.detail }}
          </small>
        </template>
      </span>
    </template>
  </component>
</template>
