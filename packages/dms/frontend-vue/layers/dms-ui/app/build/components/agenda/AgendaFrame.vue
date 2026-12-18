<script setup lang="ts">
import { computed } from "vue";
import { DMS_CARD } from "../../atoms/card";
import { atomMarker } from "../../atoms/marker";
import { atomTheme } from "../../atoms/themeOverride";
import DmsBlockInlineStatus from "../blocks/BlockInlineStatus.vue";
import BlockSaveBar from "../block-save/BlockSaveBar.vue";
import AgendaDetailsHost from "./AgendaDetailsHost.vue";
import AgendaLegend from "./AgendaLegend.vue";
import AgendaSidebar from "./AgendaSidebar.vue";
import AgendaToolbar from "./AgendaToolbar.vue";
import AgendaViewHost from "./AgendaViewHost.vue";
import { useAgendaContext } from "../../composables/agenda/useAgenda";
import { useAgendaShell } from "../../composables/agenda/useAgendaShell";
import { useAgendaHeight } from "../../composables/agenda/useAgendaHeight";
import { useAgendaPrintPage } from "../../composables/agenda/useAgendaPrintPage";
import { daysBetween } from "../../composables/agenda/agendaTime";
import { readFetchNotFound } from "../../utils/fetchNotFound";
import type { DefaultComponentProps } from "../../../../../dms-core/app/types/component";
import type { FullAgendaOptions } from "../../composables/agenda/agendaModel";

/** The options of the FullAgenda block, as the block received them. */
export interface AgendaFrameOptions
  extends DefaultComponentProps, FullAgendaOptions {}

/**
 * The FullAgenda block as it is laid out: its toolbar, sidebar, view,
 * details and states, and the save bar of a `staged` agenda, over the agenda
 * context its block provides.
 */
const { options: props } = defineProps<{ options: AgendaFrameOptions }>();

const ctx = useAgendaContext();
const cardUi = atomTheme("card", DMS_CARD)();
const shell = useAgendaShell(ctx, props);
const isPrintable = computed(() => shell.toolbar.value?.print === true);
useAgendaPrintPage(() => isPrintable.value);
const { t } = useI18n();
const rootEl = ctx.rootEl;

const { height, rootClass, rootStyle } = useAgendaHeight(() => props.height);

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
  if (!ctx.windowFailed.value) return t("dms.agenda.toolbar.stale_error");
  const days = daysBetween(ctx.range.value.from, ctx.range.value.to) + 1;
  return t(
    `dms.agenda.toolbar.${WINDOW_FAILED_KEYS.get(days) ?? "window_failed"}`,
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
    ctx.view.value.type !== "list" &&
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
const legendAbove = computed(
  () => shell.legend.value !== null && !shell.legend.value.inSidebar,
);
const showSidebarButton = computed(
  () =>
    !shell.toolbar.value &&
    Boolean(shell.sidebar.value) &&
    layout.value.sidebar === "folded",
);
const outsideSheet = computed(() => layout.value.sidebar === "overlay");
</script>

<template>
  <div
    ref="rootEl"
    data-dms-full-agenda
    :data-component-id="props.componentId"
    :data-compact="ctx.compact.value || undefined"
    :data-agenda-printable="isPrintable || undefined"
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
    <AgendaToolbar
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
    <AgendaLegend
      v-if="shell.legend.value && legendAbove"
      :legend="shell.legend.value"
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
      data-agenda-strip
    >
      <UButton
        icon="i-ph-sidebar-simple"
        size="xs"
        color="neutral"
        variant="ghost"
        :aria-label="t('dms.agenda.toolbar.sidebar')"
        data-agenda-sidebar-toggle
        @click="shell.toggleSidebar()"
      />
    </div>

    <div class="relative flex min-h-0 flex-1">
      <AgendaSidebar
        v-if="showSidebar && shell.sidebar.value"
        :sidebar="shell.sidebar.value"
        :sections="shell.sections.value"
        :legend="shell.legend.value"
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
          :aria-label="t('dms.agenda.toolbar.loading')"
        />
        <div
          v-if="hasStaleError"
          class="border-default border-b-thin relative z-30 flex items-center gap-2 bg-(--dms-error-tint) px-4 py-1.5 text-xs"
          role="alert"
          data-agenda-stale-error
        >
          <UIcon name="i-ph-warning" class="text-error size-4 shrink-0" />
          <span class="text-error flex-1">
            {{ bandText }}
          </span>
          <UButton
            size="xs"
            color="neutral"
            variant="outline"
            :label="t('dms.agenda.toolbar.retry')"
            @click="ctx.refresh()"
          />
        </div>
        <DmsBlockInlineStatus
          v-if="hasError"
          data-agenda-status
          :state="notFound ? 'not-found' : 'error'"
          :not-found="notFound"
          class="min-h-48 px-4.5"
          @retry="ctx.refresh()"
        />
        <template v-else>
          <AgendaViewHost />
          <div
            v-if="ctx.windowFailed.value"
            class="absolute inset-0 z-20"
            :style="UNREAD_RANGE_STYLE"
            aria-hidden="true"
            data-agenda-window-failed
          />
          <p
            v-if="isEmpty"
            class="bg-default/90 text-muted border-default rounded-pill border-thin pointer-events-none absolute start-1/2 top-3 z-10 -translate-x-1/2 px-3 py-1 text-xs shadow-sm rtl:translate-x-1/2"
            role="status"
            data-agenda-empty
          >
            {{ t("dms.agenda.toolbar.empty") }}
          </p>
        </template>
      </div>

      <AgendaDetailsHost :container="layout.details" />
    </div>

    <BlockSaveBar
      v-if="ctx.stagedSave.value"
      class="mx-3"
      :save="ctx.stagedSave.value"
    />

    <p class="sr-only" aria-live="polite" data-agenda-live>
      {{ ctx.liveMessage.value }}
    </p>
    <p class="sr-only" aria-live="polite" data-agenda-drag-live>
      {{ ctx.drag.announcement.value }}
    </p>
  </div>
</template>

<style src="./agendaPrint.css" />
