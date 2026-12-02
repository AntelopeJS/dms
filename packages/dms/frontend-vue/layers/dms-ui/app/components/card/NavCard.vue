<script setup lang="ts">
import { computed, useAttrs } from "vue";
import { tv } from "tailwind-variants";
import { MONO_BADGE } from "../../build/atoms/badge";
import { DMS_CARD } from "../../build/atoms/card";
import { atomTheme } from "../../build/atoms/themeOverride";
import { atomMarker } from "../../build/atoms/marker";
import type { IconWellTone } from "../icon-well/IconWell.vue";
import type { Tone } from "#dms-core/app/types/tone";
import { isString } from "#dms-core/app/utils/type-check";
import { navBadgeClass } from "../../build/utils/navBadge";

interface NavCardProps {
  /** Route, `#anchor` or URL. */
  to: string;
  icon: string;
  title: string;
  description?: string;
  /** Tone of the icon well. */
  iconTone?: IconWellTone;
  /** Live state of the target, in mono under the description ("3 unread"). */
  state?: string;
  /** Tone of the state line (`neutral` = dimmed). */
  stateTone?: Tone;
  /** The state is still loading: a placeholder holds its line. */
  statePending?: boolean;
  /** Small uppercase mono tag after the title (module tag: "SAAS"). */
  tag?: string;
  /** The target's navigation badge ("3"), in the card's top corner. */
  badge?: string;
  /** Tone of the badge; neutral grey when absent. */
  badgeTone?: Tone;
  /** Mono readout lines under the description (module tile). */
  readout?: string[];
}

defineOptions({ inheritAttrs: false });

const props = withDefaults(defineProps<NavCardProps>(), {
  description: undefined,
  iconTone: "primary",
  state: undefined,
  stateTone: "neutral",
  tag: undefined,
  badge: undefined,
  badgeTone: undefined,
  readout: undefined,
});
const attrs = useAttrs();

const theme = tv({
  slots: {
    root: "group flex flex-col gap-3 p-[18px] text-start",

    title:
      "text-highlighted line-clamp-2 min-w-0 text-sm font-[650] [overflow-wrap:anywhere]",
    tag: "bg-elevated shrink-0 text-dimmed",
    badge: "shrink-0",
    arrow:
      "text-dimmed group-hover:text-primary ms-auto size-4 shrink-0 -translate-x-[3px] opacity-0 transition group-hover:translate-x-0 group-hover:opacity-100",
    description: "text-muted text-[13px] leading-normal",
    readout:
      "text-muted grid gap-0.5 font-mono text-[11.5px] leading-[1.55] font-medium",
  },
});

const tagBadge = atomTheme("badge", MONO_BADGE)({ variant: "tag" });
const ui = theme();
const cardUi = atomTheme("card", DMS_CARD)({ interactive: true });
const rootClass = computed(() =>
  cardUi.root({
    class: ui.root({ class: isString(attrs.class) ? attrs.class : undefined }),
  }),
);
const passthrough = computed(() => {
  const { class: _class, ...rest } = attrs;
  return rest;
});

const { t } = useI18n();
</script>

<template>
  <DmsAutoLink
    :to="props.to"
    :class="rootClass"
    v-bind="{ ...passthrough, ...atomMarker({ card: 'default' }) }"
  >
    <div class="flex items-center gap-3">
      <DmsIconWell :icon="props.icon" :tone="props.iconTone" />
      <h3 :class="ui.title()">{{ props.title }}</h3>
      <span
        v-if="props.tag"
        :class="tagBadge.base({ class: ui.tag() })"
        v-bind="atomMarker({ badge: 'tag' })"
      >
        {{ props.tag }}
      </span>
      <UIcon name="i-ph-arrow-right" :class="ui.arrow()" :aria-hidden="true" />
      <span
        v-if="props.badge"
        :class="ui.badge({ class: navBadgeClass(props.badgeTone) })"
      >
        {{ props.badge }}
      </span>
    </div>

    <p v-if="props.description" :class="ui.description()">
      {{ props.description }}
    </p>

    <div v-if="props.readout?.length" :class="ui.readout()">
      <span
        v-for="(line, index) in props.readout"
        :key="index"
        class="truncate"
      >
        {{ line }}
      </span>
    </div>

    <USkeleton
      v-if="props.statePending && !props.state"
      :aria-label="t('dms.a11y.loading')"
      aria-hidden="true"
      class="mt-auto h-[18px] w-28 self-start"
    />
    <DmsStatusPill
      v-else-if="props.state"
      variant="text"
      dot="none"
      :tone="props.stateTone"
      :label="props.state"
      class="mt-auto self-start"
    />
  </DmsAutoLink>
</template>
