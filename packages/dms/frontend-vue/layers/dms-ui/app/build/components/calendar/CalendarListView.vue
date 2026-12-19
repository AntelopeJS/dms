<script setup lang="ts">
import { computed } from "vue";
import { useCalendarContext } from "../../composables/calendar/useCalendar";
import { resolveEventContent } from "../../composables/calendar/calendarChip";
import {
  buildCalendarList,
  type CalendarListRow,
} from "../../composables/calendar/calendarListLayout";
import { useComposedText } from "#dms-core/app/composables/translation/useComposedText";

const ctx = useCalendarContext();
const { t } = useI18n();
const { processText } = useComposedText();

const days = computed(() =>
  buildCalendarList(ctx.range.value.days, ctx.occurrences.value),
);
const content = computed(() => resolveEventContent());

const isEmpty = computed(
  () => !days.value.length && ctx.hasData.value && !ctx.loading.value,
);

function timeOf(row: CalendarListRow): string {
  const { occurrence } = row;
  const parts: Record<CalendarListRow["part"], () => string> = {
    allDay: () => t("dms.calendar.list.all_day"),
    middle: () => t("dms.calendar.list.all_day"),
    single: () => ctx.format.timeRange(occurrence.start, occurrence.end),
    start: () =>
      t("dms.calendar.list.from", { time: ctx.format.time(occurrence.start) }),
    end: () =>
      t("dms.calendar.list.until", { time: ctx.format.time(occurrence.end) }),
  };
  return parts[row.part]();
}

const categoryLabel = (row: CalendarListRow) => {
  const label = row.occurrence.category?.label;
  return label ? processText(label) : "";
};

function ariaLabel(row: CalendarListRow, dayKey: string): string {
  return [
    row.occurrence.event.title,
    ctx.format.day(dayKey, "long"),
    timeOf(row),
    categoryLabel(row),
    row.occurrence.event.location ?? "",
  ]
    .filter(Boolean)
    .join(", ");
}

function activate(row: CalendarListRow): void {
  if (row.occurrence.details === false) return;
  ctx.open(row.occurrence);
}

const dayTitle = (key: string, isToday: boolean) =>
  isToday ? t("dms.calendar.list.today") : ctx.format.day(key, "weekday");
const dayDate = (key: string, isToday: boolean) =>
  ctx.format.day(key, isToday ? "long" : "date");
</script>

<template>
  <div
    class="relative min-h-0 min-w-0 flex-1 overflow-auto overscroll-contain"
    :aria-label="t('dms.calendar.list.label')"
  >
    <p v-if="isEmpty" class="text-muted px-4 py-10 text-center text-sm">
      {{ t("dms.calendar.list.empty") }}
    </p>
    <section
      v-for="entry in days"
      :key="entry.day.key"
      :aria-label="ctx.format.day(entry.day.key, 'long')"
    >
      <h3
        class="border-default bg-elevated border-b-thin sticky top-0 z-10 flex items-baseline gap-2 px-3 py-1.5 text-sm"
      >
        <span
          class="font-semibold capitalize"
          :class="entry.day.isToday ? 'text-primary' : 'text-highlighted'"
        >
          {{ dayTitle(entry.day.key, entry.day.isToday) }}
        </span>
        <span class="text-muted">
          {{ dayDate(entry.day.key, entry.day.isToday) }}
        </span>
      </h3>
      <ul role="list">
        <li
          v-for="row in entry.rows"
          :key="row.key"
          class="border-default border-b-thin last:border-b-0"
        >
          <DmsRowButton
            class="hover:bg-elevated/60 @container items-start px-3 py-2"
            :class="[
              row.occurrence.event.status === 'cancelled'
                ? 'line-through opacity-60'
                : '',
              row.occurrence.event.muted ? 'opacity-60' : '',
            ]"
            :aria-label="ariaLabel(row, entry.day.key)"
            :data-calendar-occurrence="row.occurrence.key"
            @click="activate(row)"
          >
            <span
              v-if="content.time !== false"
              class="text-muted w-24 shrink-0 pt-0.5 text-xs tabular-nums sm:w-32"
            >
              {{ timeOf(row) }}
            </span>
            <span
              aria-hidden="true"
              class="rounded-pill mt-1.5 size-2.5 shrink-0"
              :class="
                row.occurrence.event.status === 'tentative'
                  ? 'border-thick bg-transparent'
                  : ''
              "
              :style="
                row.occurrence.event.status === 'tentative'
                  ? { borderColor: row.occurrence.paint.bar }
                  : { backgroundColor: row.occurrence.paint.bar }
              "
            />
            <span class="flex min-w-0 flex-1 flex-col gap-0.5">
              <span class="flex min-w-0 items-center gap-1.5">
                <UIcon
                  v-if="row.occurrence.event.icon && content.icon !== false"
                  :name="row.occurrence.event.icon"
                  class="text-muted size-3.5 shrink-0"
                />
                <span class="text-highlighted truncate text-sm font-medium">
                  {{ row.occurrence.event.title }}
                </span>
              </span>
              <span
                v-if="
                  row.occurrence.event.subtitle && content.subtitle !== false
                "
                class="text-muted truncate text-xs"
              >
                {{ row.occurrence.event.subtitle }}
              </span>
              <span
                v-if="
                  row.occurrence.event.location && content.location !== false
                "
                class="text-muted flex min-w-0 items-center gap-1 text-xs"
              >
                <UIcon name="i-ph-map-pin" class="size-3 shrink-0" />
                <span class="truncate">
                  {{ row.occurrence.event.location }}
                </span>
              </span>
            </span>
            <span
              v-if="categoryLabel(row)"
              class="text-dimmed hidden shrink-0 pt-0.5 text-xs @md:inline"
            >
              {{ categoryLabel(row) }}
            </span>
          </DmsRowButton>
        </li>
      </ul>
    </section>
  </div>
</template>
