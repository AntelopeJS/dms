<script setup lang="ts">
import { isString } from "#dms-core/app/utils/type-check";
import type { CalendarDayPick } from "../../composables/calendar/calendarModel";
import { pickedValues } from "../../composables/calendar/calendarFilters";
import { parseDate } from "@internationalized/date";
import { computed, ref } from "vue";
import CalendarViewSwitcher from "./CalendarViewSwitcher.vue";
import { useCalendarContext } from "../../composables/calendar/useCalendar";
import { useCalendarCreateLabel } from "../../composables/calendar/useCalendarCreateLabel";
import type { ResolvedCalendarToolbar } from "../../composables/calendar/calendarShell";
import type { CalendarQuickFilter } from "../../../types/calendar.generated";
import { useComposedText } from "#dms-core/app/composables/translation/useComposedText";

/**
 * The toolbar of the calendar: title, Today, ‹ ›, the period (a calendar to
 * jump to a day with `datePicker`), the views, search, quickFilters, the create
 * button (a "Read-only" pill in its place when the calendar has no
 * `source.saveUrl`), custom buttons, refresh, print, ICS export and the
 * sidebar button.
 * It wraps onto more lines in a narrow container.
 */
interface CalendarToolbarProps {
  parts: ResolvedCalendarToolbar;
  switcher: "none" | "segmented" | "select";
  /** A sidebar exists: offer its button. */
  hasSidebar: boolean;
  /** The sidebar shows (column or sheet): the button reads pressed. */
  sidebarShown: boolean;
  /**
   * The sidebar is open as a modal sheet: the toolbar is out of reach but
   * for the sidebar button, which closes it.
   */
  sheetOpen?: boolean;
}

const props = defineProps<CalendarToolbarProps>();
const emit = defineEmits<{
  "toggle-sidebar": [];
  create: [];
  "export-ics": [];
}>();

const ctx = useCalendarContext();
const anchorDate = computed(() => parseDate(ctx.anchor.value));
const { t } = useI18n();
const { processText } = useComposedText();

const raw = computed(() => ctx.options.value.raw);
const title = computed(() =>
  props.parts.title && raw.value.title ? processText(raw.value.title) : "",
);
const description = computed(() =>
  props.parts.title && raw.value.description
    ? processText(raw.value.description)
    : "",
);
const canCreate = computed(() => ctx.options.value.canCreate);
const readOnly = computed(() => !ctx.options.value.editable);
const createLabel = useCalendarCreateLabel(ctx);
const customButtons = computed(() => ctx.options.value.customButtons);
const quickFilters = computed(() => raw.value.quickFilters ?? []);
const hasHeader = computed(
  () =>
    Boolean(title.value || description.value) ||
    customButtons.value.length > 0 ||
    canCreate.value ||
    readOnly.value,
);

const period = computed(() => ctx.format.title.value);
const printPeriod = () => window.print();
const pickerOpen = ref(false);
const pickDay = (day: CalendarDayPick) => {
  if (!isString(day) || !day) return;
  pickerOpen.value = false;
  ctx.goTo(day);
};

interface QuickFilterItem {
  label: string;
  value?: string;
  icon?: string;
}

const quickFilterItems = (
  quickFilter: CalendarQuickFilter,
): QuickFilterItem[] => [
  {
    label: quickFilter.allLabel
      ? processText(quickFilter.allLabel)
      : t("dms.calendar.toolbar.quick_filter_all"),
  },
  ...quickFilter.options.map((option) => ({
    label: processText(option.label),
    value: option.value,
    icon: option.icon,
  })),
];
const quickFilterValue = (quickFilter: CalendarQuickFilter) => {
  const values = pickedValues(ctx.quickFilterValues.value, quickFilter.field);
  return quickFilter.multiple ? values : values[0];
};
const setQuickFilter = (
  quickFilter: CalendarQuickFilter,
  value: string | (string | undefined)[] | null | undefined,
) => {
  const values = Array.isArray(value)
    ? value.includes(undefined)
      ? []
      : value.filter(isString)
    : value
      ? [value]
      : [];
  ctx.quickFilterValues.value = {
    ...ctx.quickFilterValues.value,
    [quickFilter.field]: values,
  };
};
</script>

<template>
  <div class="border-default border-b-thin" data-calendar-toolbar>
    <div
      v-if="hasHeader"
      :inert="props.sheetOpen || undefined"
      :class="[
        'flex items-start gap-x-3 gap-y-2 px-4 pt-3',
        ctx.compact.value ? 'flex-col' : 'flex-wrap',
      ]"
      data-calendar-toolbar-header
    >
      <div
        v-if="title || description"
        :class="ctx.compact.value ? 'w-full' : 'min-w-0 flex-1'"
        data-calendar-toolbar-title
      >
        <h2
          v-if="title"
          :class="[
            'text-highlighted text-base font-semibold',
            !ctx.compact.value && 'truncate',
          ]"
        >
          {{ title }}
        </h2>
        <p v-if="description" class="text-muted text-sm">{{ description }}</p>
      </div>
      <div
        :class="[
          'flex flex-wrap items-center gap-2',
          ctx.compact.value ? 'w-full' : 'ms-auto',
        ]"
        data-calendar-toolbar-actions
      >
        <UButton
          v-for="action in customButtons"
          :key="action.id"
          :label="processText(action.label)"
          :icon="action.icon"
          color="neutral"
          variant="outline"
          size="sm"
          @click="ctx.runCustomButton(action)"
        />
        <UBadge
          v-if="readOnly"
          color="neutral"
          variant="subtle"
          size="md"
          icon="i-ph-lock-simple"
          class="rounded-pill"
          data-calendar-read-only
        >
          {{ t("dms.calendar.toolbar.read_only") }}
        </UBadge>
        <UButton
          v-if="canCreate"
          icon="i-ph-plus"
          size="sm"
          :label="createLabel"
          data-calendar-create
          @click="emit('create')"
        />
      </div>
    </div>

    <div class="flex flex-wrap items-center gap-2 px-4 py-2.5">
      <UTooltip
        v-if="props.hasSidebar"
        :text="t('dms.calendar.toolbar.sidebar')"
      >
        <UButton
          icon="i-ph-sidebar-simple"
          size="sm"
          color="neutral"
          :variant="props.sidebarShown ? 'soft' : 'ghost'"
          :aria-label="t('dms.calendar.toolbar.sidebar')"
          :aria-pressed="props.sidebarShown"
          data-calendar-sidebar-toggle
          @click="emit('toggle-sidebar')"
        />
      </UTooltip>
      <div class="contents" :inert="props.sheetOpen || undefined">
        <UButton
          v-if="props.parts.today"
          size="sm"
          color="neutral"
          variant="outline"
          :label="t('dms.calendar.toolbar.today')"
          data-calendar-today
          @click="ctx.goToday()"
        />
        <div v-if="props.parts.navigation" class="flex items-center">
          <UButton
            icon="i-ph-caret-left"
            size="sm"
            color="neutral"
            variant="ghost"
            :aria-label="t('dms.calendar.toolbar.previous')"
            @click="ctx.go(-1)"
          />
          <UButton
            icon="i-ph-caret-right"
            size="sm"
            color="neutral"
            variant="ghost"
            :aria-label="t('dms.calendar.toolbar.next')"
            @click="ctx.go(1)"
          />
        </div>
        <UPopover v-if="props.parts.datePicker" v-model:open="pickerOpen">
          <UButton
            size="sm"
            color="neutral"
            variant="ghost"
            trailing-icon="i-ph-caret-down"
            class="text-highlighted font-semibold"
            :label="period"
            :aria-label="
              t('dms.calendar.toolbar.pick_date', {
                period: period,
              })
            "
            data-calendar-period-picker
          />
          <template #content>
            <DmsInputCalendar
              class="p-2"
              :model-value="anchorDate"
              :week-starts-on="ctx.options.value.weekStartsOn"
              @update:model-value="pickDay"
            />
          </template>
        </UPopover>
        <h3
          v-else
          class="text-highlighted text-sm font-semibold"
          aria-live="polite"
          data-calendar-period
        >
          {{ period }}
        </h3>
        <span v-if="props.parts.datePicker" class="sr-only" aria-live="polite">
          {{ period }}
        </span>

        <div class="ms-auto flex flex-wrap items-center gap-2">
          <UInput
            v-if="raw.search"
            v-model="ctx.search.value"
            icon="i-ph-magnifying-glass"
            size="sm"
            class="w-full @md:w-52"
            :placeholder="t('dms.calendar.toolbar.search')"
            :aria-label="t('dms.calendar.toolbar.search')"
          />
          <USelectMenu
            v-for="quickFilter in quickFilters"
            :key="quickFilter.field"
            :model-value="quickFilterValue(quickFilter)"
            :items="quickFilterItems(quickFilter)"
            value-key="value"
            :multiple="quickFilter.multiple"
            :icon="quickFilter.icon ?? 'i-ph-funnel'"
            :placeholder="processText(quickFilter.label)"
            :aria-label="processText(quickFilter.label)"
            size="sm"
            class="min-w-36"
            @update:model-value="setQuickFilter(quickFilter, $event)"
          />
          <CalendarViewSwitcher
            v-if="props.switcher !== 'none'"
            :mode="props.switcher"
          />
          <UTooltip
            v-if="props.parts.refresh"
            :text="t('dms.calendar.toolbar.refresh')"
          >
            <UButton
              icon="i-ph-arrows-clockwise"
              size="sm"
              color="neutral"
              variant="ghost"
              :loading="ctx.loading.value"
              :aria-label="t('dms.calendar.toolbar.refresh')"
              @click="ctx.refresh()"
            />
          </UTooltip>
          <UTooltip
            v-if="props.parts.print"
            :text="t('dms.calendar.toolbar.print')"
          >
            <UButton
              icon="i-ph-printer"
              size="sm"
              color="neutral"
              variant="ghost"
              :aria-label="t('dms.calendar.toolbar.print')"
              data-calendar-print
              @click="printPeriod()"
            />
          </UTooltip>
          <UTooltip
            v-if="props.parts.exportIcs"
            :text="t('dms.calendar.toolbar.export_ics')"
          >
            <UButton
              icon="i-ph-download-simple"
              size="sm"
              color="neutral"
              variant="ghost"
              :aria-label="t('dms.calendar.toolbar.export_ics')"
              @click="emit('export-ics')"
            />
          </UTooltip>
        </div>
      </div>
    </div>
    <div class="contents" :inert="props.sheetOpen || undefined">
      <slot />
    </div>
  </div>
</template>
