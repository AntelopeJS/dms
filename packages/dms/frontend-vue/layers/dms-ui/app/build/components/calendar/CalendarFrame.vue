<script setup lang="ts">
import { computed } from "vue";
import { DMS_CARD } from "../../atoms/card";
import { atomMarker } from "../../atoms/marker";
import { atomTheme } from "../../atoms/themeOverride";
import DmsBlockInlineStatus from "../blocks/BlockInlineStatus.vue";
import BlockSaveBar from "../block-save/BlockSaveBar.vue";
import CalendarDetailsHost from "./CalendarDetailsHost.vue";
import CalendarLegend from "./CalendarLegend.vue";
import CalendarSidebar from "./CalendarSidebar.vue";
import CalendarToolbar from "./CalendarToolbar.vue";
import CalendarViewHost from "./CalendarViewHost.vue";
import { useCalendarContext } from "../../composables/calendar/useCalendar";
import { useCalendarShell } from "../../composables/calendar/useCalendarShell";
import { useCalendarEmpty } from "../../composables/calendar/useCalendarEmpty";
import { useCalendarHeight } from "../../composables/calendar/useCalendarHeight";
import { useCalendarPrintPage } from "../../composables/calendar/useCalendarPrintPage";
import { daysBetween } from "../../composables/calendar/calendarTime";
import { readFetchNotFound } from "../../utils/fetchNotFound";
import type { DefaultComponentProps } from "../../../../../dms-core/app/types/component";
import type { CalendarOptions } from "../../composables/calendar/calendarModel";

/** The options of the Calendar block, as the block received them. */
export interface CalendarFrameOptions
  extends DefaultComponentProps, CalendarOptions {}

/**
 * The Calendar block as it is laid out: its toolbar, sidebar, view,
 * details and states, and the save bar of a `staged` calendar, over the calendar
 * context its block provides.
 */
const { options: props } = defineProps<{ options: CalendarFrameOptions }>();

const ctx = useCalendarContext();
const cardUi = atomTheme("card", DMS_CARD)();
const shell = useCalendarShell(ctx, props);
const isPrintable = computed(() => shell.toolbar.value?.print === true);
useCalendarPrintPage(() => isPrintable.value);
const { t } = useI18n();
const rootEl = ctx.rootEl;

const { height, rootClass, rootStyle } = useCalendarHeight(() => props.height);

const hasError = computed(
  () =>
    !ctx.loading.value &&
    Boolean(ctx.error.value) &&
    !ctx.windowFailed.value &&
    ctx.occurrences.value.length === 0,
);
const hasStaleError = computed(
  () => !ctx.loading.value && Boolean(ctx.error.value) && !hasError.value,
);
const WINDOW_FAILED_KEYS = new Map([
  [1, "window_failed_day"],
  [7, "window_failed_week"],
]);
const bandText = computed(() => {
  if (!ctx.windowFailed.value) return t("dms.calendar.toolbar.stale_error");
  const days = daysBetween(ctx.range.value.from, ctx.range.value.to) + 1;
  return t(
    `dms.calendar.toolbar.${WINDOW_FAILED_KEYS.get(days) ?? "window_failed"}`,
  );
});
const UNREAD_RANGE_STYLE = {
  backgroundImage:
    "repeating-linear-gradient(135deg, var(--ui-border) 0 1px, transparent 1px 10px)",
  backgroundColor: "color-mix(in oklab, var(--ui-bg) 70%, transparent)",
};
const notFound = computed(() =>
  hasError.value ? readFetchNotFound(ctx.error.value) : null,
);
const isEmpty = computed(
  () =>
    ctx.hasData.value &&
    !ctx.loading.value &&
    !hasError.value &&
    !ctx.windowFailed.value &&
    ctx.occurrences.value.length === 0,
);
const { layout } = shell;
const sidebarRight = computed(() => shell.sidebar.value?.position === "right");
const sidebarMode = computed(() =>
  layout.value.sidebar === "overlay" ? "overlay" : "column",
);
const showSidebar = computed(
  () => layout.value.sidebar === "column" || layout.value.sidebar === "overlay",
);
const legendAbove = computed(() => shell.legend.value === "above");
const showSidebarButton = computed(
  () =>
    !shell.toolbar.value &&
    Boolean(shell.sidebar.value) &&
    layout.value.sidebar === "folded",
);
const outsideSheet = computed(() => layout.value.sidebar === "overlay");
const emptyText = useCalendarEmpty(ctx, () => Boolean(shell.toolbar.value));
</script>

<template>
  <div
    ref="rootEl"
    data-dms-calendar
    :data-component-id="props.componentId"
    :data-compact="ctx.compact.value || undefined"
    :data-calendar-printable="isPrintable || undefined"
    :data-height="height.fill ? 'fill' : height.height"
    v-bind="atomMarker({ card: 'default' })"
    :class="[
      cardUi.root({
        class: '@container relative flex min-w-0 flex-col overflow-hidden',
      }),
      rootClass,
    ]"
    :style="rootStyle"
  >
    <CalendarToolbar
      v-if="shell.toolbar.value"
      :sheet-open="outsideSheet"
      :parts="shell.toolbar.value"
      :switcher="layout.switcher"
      :has-sidebar="Boolean(shell.sidebar.value)"
      :sidebar-shown="shell.sidebarShown.value"
      @toggle-sidebar="shell.toggleSidebar()"
      @create="ctx.createNew()"
      @export-ics="ctx.exportIcs()"
    />
    <CalendarLegend
      v-if="legendAbove"
      :inert="outsideSheet || undefined"
      layout="inline"
      class="border-default border-b-thin"
    />
    <div
      v-if="showSidebarButton"
      :class="[
        'border-default border-b-thin flex items-center gap-2 px-2 py-1',
        sidebarRight && 'flex-row-reverse',
      ]"
      data-calendar-strip
    >
      <UButton
        icon="i-ph-sidebar-simple"
        size="xs"
        color="neutral"
        variant="ghost"
        :aria-label="t('dms.calendar.toolbar.sidebar')"
        data-calendar-sidebar-toggle
        @click="shell.toggleSidebar()"
      />
    </div>

    <div class="relative flex min-h-0 flex-1">
      <CalendarSidebar
        v-if="showSidebar && shell.sidebar.value"
        :sidebar="shell.sidebar.value"
        :sections="shell.sections.value"
        :has-legend="shell.legend.value === 'sidebar'"
        :mode="sidebarMode"
        :dragging="ctx.drag.active.value"
        @close="shell.overlayOpen.value = false"
        @fold="ctx.sidebarOpen.value = false"
      />

      <div class="relative flex min-h-0 min-w-0 flex-1 flex-col">
        <div
          v-if="ctx.loading.value"
          class="bg-primary/60 absolute inset-x-0 top-0 z-20 h-0.5 animate-pulse"
          role="progressbar"
          :aria-label="t('dms.calendar.toolbar.loading')"
        />
        <div
          v-if="hasStaleError"
          class="border-default border-b-thin relative z-30 flex items-center gap-2 bg-(--dms-error-tint) px-4 py-1.5 text-xs"
          role="alert"
          data-calendar-stale-error
        >
          <UIcon name="i-ph-warning" class="text-error size-4 shrink-0" />
          <span class="text-error flex-1">
            {{ bandText }}
          </span>
          <UButton
            size="xs"
            color="neutral"
            variant="outline"
            :label="t('dms.calendar.toolbar.retry')"
            @click="ctx.refresh()"
          />
        </div>
        <DmsBlockInlineStatus
          v-if="hasError"
          data-calendar-status
          :state="notFound ? 'not-found' : 'error'"
          :not-found="notFound"
          class="min-h-48 px-4.5"
          @retry="ctx.refresh()"
        />
        <template v-else>
          <CalendarViewHost />
          <div
            v-if="ctx.windowFailed.value"
            class="absolute inset-0 z-20"
            :style="UNREAD_RANGE_STYLE"
            aria-hidden="true"
            data-calendar-window-failed
          />
          <div
            v-if="isEmpty"
            class="pointer-events-none absolute inset-x-0 top-1/4 z-10 flex justify-center px-4"
            role="status"
            data-calendar-empty
          >
            <div
              class="bg-default/95 border-default border-thin flex max-w-xs flex-col items-center gap-1 rounded-lg px-5 py-4 text-center shadow-sm"
            >
              <UIcon
                name="i-ph-calendar-blank"
                class="text-dimmed mb-1 size-7"
              />
              <p class="text-highlighted text-sm font-medium">
                {{ emptyText.message }}
              </p>
              <p
                v-if="emptyText.hint"
                class="text-muted text-xs"
                data-calendar-empty-hint
              >
                {{ emptyText.hint }}
              </p>
            </div>
          </div>
        </template>
      </div>

      <CalendarDetailsHost :container="layout.details" />
    </div>

    <BlockSaveBar
      v-if="ctx.stagedSave.value"
      class="mx-3"
      :save="ctx.stagedSave.value"
    />

    <p class="sr-only" aria-live="polite" data-calendar-live>
      {{ ctx.liveMessage.value }}
    </p>
    <p class="sr-only" aria-live="polite" data-calendar-drag-live>
      {{ ctx.drag.announcement.value }}
    </p>
  </div>
</template>

<style src="./calendarPrint.css" />
