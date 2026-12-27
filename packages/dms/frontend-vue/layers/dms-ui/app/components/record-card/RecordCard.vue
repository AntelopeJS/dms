<script setup lang="ts">
import type { Slot } from "vue";

import type { ButtonProps } from "@nuxt/ui";
import { tv } from "../../build/utils/tv";
import { DMS_CARD } from "../../build/atoms/card";
import { atomTheme } from "../../build/atoms/themeOverride";
import { atomMarker } from "../../build/atoms/marker";
import { boundButtons } from "../../build/utils/boundOptions";
import type { Tone } from "#dms-core/app/types/tone";

/** The pill at the card's top right ("Builder", "Local", "Legacy"). */
export interface RecordCardBadge {
  label: string;
  tone?: Tone;
}

interface RecordCardProps {
  /** Icon drawn in a tinted well before the title. */
  icon?: string;
  /** Tone of the icon well. Defaults to `primary`. */
  tone?: Tone;
  title: string;
  /** Mono line under the title (a package, a slug, an order). */
  subtitle?: string;
  badge?: RecordCardBadge;
  description?: string;
  /** Small chips in the card's footer. */
  tags?: string[];
  /** Mono note at the footer's end ("31 uses"). */
  meta?: string;
  /** Buttons in the footer, after the tags. */
  actions?: ButtonProps[];
  /** Draws the card selected (accent ring). */
  selected?: boolean;
  /** Draws the card dimmed (a record set aside). */
  muted?: boolean;
  /**
   * The whole card opens the record: hover state, keyboard focus, `open`
   * emitted on a click or Enter.
   */
  interactive?: boolean;
}

interface RecordCardSlots {
  /** Content between the description and the footer. */
  default?: () => ReturnType<Slot>;
  /** Replaces the badge (a switch, a menu). */
  aside?: () => ReturnType<Slot>;
  /** Replaces the footer's buttons. */
  actions?: () => ReturnType<Slot>;
}

const props = withDefaults(defineProps<RecordCardProps>(), {
  icon: undefined,
  tone: "primary",
  subtitle: undefined,
  badge: undefined,
  description: undefined,
  tags: () => [],
  meta: undefined,
  actions: () => [],
  selected: false,
  muted: false,
  interactive: false,
});
const emit = defineEmits<{ open: [] }>();
const slots = defineSlots<RecordCardSlots>();

const theme = tv({
  slots: {
    root: "flex min-w-0 flex-col gap-3 p-4.5 text-start transition-colors",
    head: "flex min-w-0 items-start gap-3",
    identity: "flex min-w-0 flex-1 flex-col gap-0.5",
    title: "truncate font-label text-sm font-semibold text-highlighted",
    subtitle: "truncate font-label text-xs text-dimmed",
    description: "line-clamp-3 text-md leading-5 text-muted",
    footer:
      "mt-auto flex min-w-0 items-center gap-2 border-t-thin border-default pt-3",
    tags: "flex min-w-0 flex-1 flex-wrap items-center gap-1.5",
    tag: "rounded-sm bg-elevated px-1.5 py-0.5 text-xs font-medium text-toned",
    meta: "ms-auto shrink-0 font-label text-xs text-dimmed",
    actions: "flex shrink-0 items-center gap-1",
  },
  variants: {
    interactive: {
      true: {
        root: "cursor-pointer hover:border-accented focus-visible:outline-2 focus-visible:outline-(--dms-accent-line)",
      },
    },
    selected: {
      true: { root: "ring-2 ring-(--dms-accent-line)" },
    },
    muted: {
      true: { root: "opacity-70" },
    },
  },
});

const ui = computed(() =>
  theme({
    interactive: props.interactive,
    selected: props.selected,
    muted: props.muted,
  }),
);
const cardUi = atomTheme("card", DMS_CARD)();

const boundActions = computed(() => boundButtons(props.actions));

const hasFooter = computed(
  () =>
    props.tags.length > 0 ||
    !!props.meta ||
    boundActions.value.length > 0 ||
    !!slots.actions,
);

const open = () => {
  if (props.interactive) emit("open");
};

const onAsideClick = (event: MouseEvent) => {
  if (slots.aside) event.stopPropagation();
};
</script>

<template>
  <article
    :class="cardUi.root({ class: ui.root() })"
    v-bind="atomMarker({ card: 'default' })"
    :tabindex="interactive ? 0 : undefined"
    :aria-selected="interactive ? selected : undefined"
    @click="open"
    @keydown.enter.self="open"
  >
    <div :class="ui.head()">
      <DmsIconWell v-if="icon" :icon="icon" :tone="tone" size="sm" />
      <div :class="ui.identity()">
        <span :class="ui.title()" :title="title">{{ title }}</span>
        <span v-if="subtitle" :class="ui.subtitle()">{{ subtitle }}</span>
      </div>
      <div class="contents" @click="onAsideClick">
        <slot name="aside">
          <DmsStatusPill
            v-if="badge"
            :label="badge.label"
            :tone="badge.tone ?? 'neutral'"
            dot="none"
            size="sm"
          />
        </slot>
      </div>
    </div>
    <p v-if="description" :class="ui.description()">{{ description }}</p>
    <slot />
    <div v-if="hasFooter" :class="ui.footer()">
      <div v-if="tags.length > 0" :class="ui.tags()">
        <span v-for="tag in tags" :key="tag" :class="ui.tag()">{{ tag }}</span>
      </div>
      <span v-if="meta" :class="ui.meta()">{{ meta }}</span>
      <!-- A button acts on the record without opening it. -->
      <div
        v-if="boundActions.length > 0 || slots.actions"
        :class="ui.actions()"
        @click.stop
        @keydown.enter.stop
      >
        <slot name="actions">
          <UButton
            v-for="(action, index) in boundActions"
            :key="index"
            size="xs"
            color="neutral"
            variant="outline"
            v-bind="action"
          />
        </slot>
      </div>
    </div>
  </article>
</template>
