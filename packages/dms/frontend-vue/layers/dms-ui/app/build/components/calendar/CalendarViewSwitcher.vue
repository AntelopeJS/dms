<script setup lang="ts">
import { computed } from "vue";
import { useCalendarContext } from "../../composables/calendar/useCalendar";
import { compactCalendarView } from "../../composables/calendar/calendarRange";

/**
 * The views of the calendar: segments on a wide toolbar, a select on a narrow
 * one, showing the view drawn. A compact calendar draws another view for a
 * wide grid (a week as its day): it does not offer a view that would only
 * draw another one of the list.
 */
interface CalendarViewSwitcherProps {
  mode: "segmented" | "select";
}

const props = defineProps<CalendarViewSwitcherProps>();
const ctx = useCalendarContext();
const { t } = useI18n();

interface ViewItem {
  label: string;
  value: string;
  draws: string;
}

const MADE_UP = "made-up:";

const items = computed<ViewItem[]>(() => {
  const views = ctx.views.value;
  if (!ctx.compact.value)
    return views.map((view) => ({
      label: view.label,
      value: view.id,
      draws: view.id,
    }));
  const seen = new Set<string>();
  const result: ViewItem[] = [];
  for (const view of views) {
    const drawn = compactCalendarView(view, views);
    const isListed = views.some((item) => item.id === drawn.id);
    if (drawn.id !== view.id && isListed) continue;
    const madeUp = drawn.id !== view.id;
    const key = madeUp ? `${MADE_UP}${drawn.type}` : view.id;
    if (seen.has(key)) continue;
    seen.add(key);
    result.push({
      label: madeUp ? t(`dms.calendar.views.${drawn.type}`) : view.label,
      value: view.id,
      draws: key,
    });
  }
  return result;
});
const value = computed(() => {
  const drawn = ctx.view.value;
  const isListed = ctx.views.value.some((view) => view.id === drawn.id);
  const draws = isListed ? drawn.id : `${MADE_UP}${drawn.type}`;
  return (
    items.value.find((item) => item.draws === draws)?.value ??
    ctx.pickedViewId.value
  );
});
const label = computed(() => t("dms.calendar.toolbar.view"));
</script>

<template>
  <DmsSegmentedControl
    v-if="props.mode === 'segmented'"
    :model-value="value"
    :items="items"
    :aria-label="label"
    size="sm"
    data-calendar-view-switcher="segmented"
    @update:model-value="ctx.setView(String($event))"
  />
  <USelect
    v-else
    :model-value="value"
    :items="items"
    value-key="value"
    size="sm"
    class="min-w-28"
    :aria-label="label"
    data-calendar-view-switcher="select"
    @update:model-value="ctx.setView(String($event))"
  />
</template>
