<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import { tv } from "../../build/utils/tv";
import { atomTheme } from "../../build/atoms/themeOverride";
import { atomMarker } from "../../build/atoms/marker";
import { usePageLive } from "../../composables/live/usePageLive";
import { useUpdatedLabel } from "../../build/composables/live/useUpdatedLabel";
import { useLiveToggleShortcut } from "../../build/composables/live/useLiveToggleShortcut";
import { HIDDEN_TAB_NOTE } from "../../build/composables/live/pageLiveController";
import type { ConfirmTranslate } from "../../build/composables/confirm/confirmDialogTexts";
import {
  missedRowsText,
  showLiveNote,
} from "../../build/composables/live/liveNotes";
import {
  type PageToolbarSize,
  usePageToolbar,
  useToolbarLiveToggle,
} from "../../build/composables/page-toolbar/pageToolbarContext";
import { PAGE_TOOLBAR_CONTROL_HEIGHT_CLASSES } from "../../build/composables/page-toolbar/toolbarControlHeight";
import type { DefaultComponentProps } from "../../../../dms-core/app/types/component";

interface LiveToggleBlockProps extends Partial<DefaultComponentProps> {
  align?: "left" | "center" | "right";
  /** Shows "updated N s ago". */
  showUpdatedAt?: boolean;
  /** `segmented` (Live / Pause segments) or `pill` (a pulsing Live pill). */
  variant?: "segmented" | "pill";
  /** How large it is drawn; the holding `PageToolbar`'s size, else `sm`. */
  size?: PageToolbarSize;
  /** What the paused toggle calls the missed events, given `{count}`. */
  missedLabel?: string;
}

const props = withDefaults(defineProps<LiveToggleBlockProps>(), {
  align: "right",
  showUpdatedAt: true,
  variant: "segmented",
  size: undefined,
  missedLabel: undefined,
});

const DIRECT = "direct";
const PAUSE = "pause";
const DEFAULT_SIZE: PageToolbarSize = "sm";
const theme = tv({
  slots: {
    root: "dms-live-toggle flex flex-wrap items-center gap-x-2.5 gap-y-1",
    status: "dms-live-toggle__status text-muted min-w-0 tabular-nums",
    updated: "text-muted inline-flex items-center gap-1.5 tabular-nums",
    polling: "dms-live-toggle__polling size-3.5 shrink-0",
    pill: "border-default bg-default inline-flex shrink-0 items-stretch gap-0.5 rounded-md border-thin p-0.5",
    pillButton:
      "focus-visible:outline-primary flex h-full items-center rounded-sm font-medium transition-colors focus-visible:outline-2",
    dot: "dms-live-toggle__dot size-2 rounded-pill",
    pauseIcon: "size-3",
  },
  variants: {
    align: {
      left: { root: "justify-start" },
      center: { root: "justify-center" },
      right: { root: "justify-end" },
    },
    variant: {
      segmented: { root: "dms-live-toggle--segmented" },
      pill: { root: "dms-live-toggle--pill" },
    },
    size: {
      xs: {
        status: "text-xs",
        updated: "text-xs",
        pillButton: "gap-1 px-1.5 text-2xs",
      },
      sm: {
        status: "text-xs",
        updated: "text-xs",
        pillButton: "gap-1.5 px-2 text-xs",
      },
      md: {
        status: "text-md",
        updated: "text-md",
        pillButton: "gap-1.5 px-2.5 text-md",
      },
    },
    state: {
      live: { pillButton: "bg-success/10 text-success hover:bg-success/10" },
      paused: { pillButton: "bg-elevated text-highlighted hover:bg-elevated" },
      idle: { pillButton: "text-muted hover:text-default hover:bg-elevated" },
    },
    live: {
      true: { dot: "bg-success motion-safe:animate-pulse" },
      false: { dot: "bg-(--ui-border-accented)" },
    },
    polling: { false: { polling: "invisible" } },
  },
});
const liveToggle = atomTheme("liveToggle", theme);

const { t } = useI18n();
const translate: ConfirmTranslate = t;
const live = usePageLive();
const toolbar = usePageToolbar();
useToolbarLiveToggle(toolbar);
const size = computed(() => props.size ?? toolbar?.size.value ?? DEFAULT_SIZE);
const ui = computed(() =>
  liveToggle({
    align: props.align,
    variant: props.variant,
    size: size.value,
    live: live.isLive.value,
    polling: live.isPolling.value,
  }),
);
const pillButton = (active: boolean, state: "live" | "paused") =>
  liveToggle({ size: size.value, state: active ? state : "idle" }).pillButton();
const heightClass = computed(
  () => PAGE_TOOLBAR_CONTROL_HEIGHT_CLASSES[size.value],
);

const isMounted = ref(false);
onMounted(() => (isMounted.value = true));
const updatedText = useUpdatedLabel(
  () => live.lastUpdatedAt.value,
  props.showUpdatedAt,
);

const mode = computed({
  get: () => (live.isPaused.value ? PAUSE : DIRECT),
  set: (next: string | number) => {
    if (next === PAUSE) live.pause();
    else live.resume();
  },
});

const items = computed(() => [
  { value: DIRECT, label: t("dms.live.direct"), icon: "i-ph-broadcast" },
  { value: PAUSE, label: t("dms.live.pause"), icon: "i-ph-pause" },
]);

const updatedLabel = computed(() => (isMounted.value ? updatedText.value : ""));

const missedText = computed(() => {
  const count = live.missedCount.value;
  if (count === 0) return "";
  return missedRowsText(count, props.missedLabel, translate);
});

const pausedText = computed(() => {
  const reason = live.pauseReason.value;
  return [
    t("dms.live.paused"),
    reason ? showLiveNote(reason, translate).text : "",
    missedText.value,
  ]
    .filter((part) => part !== "")
    .join(" · ");
});

const detail = computed(() => {
  const note = live.missedDetail.value;
  if (!note || live.missedCount.value === 0) return null;
  return showLiveNote(note, translate);
});

const canResume = computed(
  () =>
    live.isPaused.value &&
    live.pauseReason.value?.text !== HIDDEN_TAB_NOTE.text,
);

useLiveToggleShortcut(() => live.toggle());
</script>

<template>
  <div
    v-if="live.isEnabled.value"
    :class="ui.root()"
    v-bind="atomMarker({ liveToggle: props.variant })"
  >
    <span v-if="live.isPaused.value" :class="ui.status()" aria-live="polite">
      {{ pausedText }}
      <span v-if="detail" :class="detail.toneClass">· {{ detail.text }}</span>
    </span>
    <span v-else-if="showUpdatedAt" :class="ui.updated()" aria-live="off">
      {{ updatedLabel }}
      <!-- The polling hint, its box always kept: showing it never widens the
           toggle, which would wrap the toolbar and move the page. -->
      <UIcon
        name="i-ph-wifi-slash"
        :class="ui.polling()"
        :title="live.isPolling.value ? t('dms.live.polling') : undefined"
        :aria-label="live.isPolling.value ? t('dms.live.polling') : undefined"
        :aria-hidden="!live.isPolling.value || undefined"
      />
    </span>
    <div
      v-if="variant === 'pill'"
      role="group"
      :aria-label="t('dms.live.aria_label')"
      :class="ui.pill({ class: heightClass })"
    >
      <UButton
        color="neutral"
        variant="ghost"
        data-value="direct"
        :aria-pressed="live.isLive.value"
        :class="pillButton(live.isLive.value, 'live')"
        @click="live.resume()"
      >
        <span :class="ui.dot()" />
        {{ t("dms.live.direct") }}
      </UButton>
      <UButton
        color="neutral"
        variant="ghost"
        data-value="pause"
        :aria-pressed="live.isPaused.value"
        :class="pillButton(live.isPaused.value, 'paused')"
        @click="live.pause()"
      >
        <UIcon name="i-ph-pause-fill" :class="ui.pauseIcon()" />
        {{ t("dms.live.pause") }}
      </UButton>
    </div>
    <DmsSegmentedControl
      v-else
      v-model="mode"
      :items="items"
      :aria-label="t('dms.live.aria_label')"
      :size="size"
    />
    <UButton
      v-if="variant === 'pill' && canResume"
      data-action="resume"
      :size="size"
      :class="heightClass"
      color="neutral"
      variant="soft"
      icon="i-ph-play-fill"
      :label="t('dms.live.resume')"
      @click="live.resume()"
    />
  </div>
</template>
