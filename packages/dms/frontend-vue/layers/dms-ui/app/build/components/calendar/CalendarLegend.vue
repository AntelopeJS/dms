<script setup lang="ts">
import { computed } from "vue";
import { useCalendarContext } from "../../composables/calendar/useCalendar";
import { calendarPaint } from "../../composables/calendar/calendarPaint";
import type { CalendarCategory } from "../../../types/calendar.generated";
import { useComposedText } from "#dms-core/app/composables/translation/useComposedText";

/**
 * The categories of the calendar: a toggle in each category's colour showing
 * or hiding its events, and its count in the range, by group. A list in the
 * sidebar, a wrapping line above the views.
 */
interface CalendarLegendProps {
  layout: "list" | "inline";
}

const props = defineProps<CalendarLegendProps>();
const ctx = useCalendarContext();
const { t } = useI18n();
const { processText } = useComposedText();

const title = computed(() => t("dms.calendar.sidebar.categories"));
const isShown = (category: CalendarCategory) =>
  !ctx.hiddenCategories.value.has(category.id);
const countOf = (category: CalendarCategory) =>
  ctx.categoryCounts.value.get(category.id) ?? 0;
const swatchStyle = (category: CalendarCategory) => {
  const paint = calendarPaint(category.color);
  return isShown(category)
    ? {
        backgroundColor: paint.bar,
        borderColor: paint.bar,
        color: "var(--ui-text-inverted)",
      }
    : { borderColor: paint.bar };
};
const countLabel = (category: CalendarCategory) =>
  t(
    "dms.calendar.sidebar.category_count",
    { name: processText(category.label), count: countOf(category) },
    countOf(category),
  );
const isInline = computed(() => props.layout === "inline");
</script>

<template>
  <section
    :aria-label="title"
    data-calendar-legend
    :class="
      isInline
        ? 'flex flex-wrap items-center gap-x-4 gap-y-1.5 px-4 py-2'
        : 'flex flex-col gap-3'
    "
  >
    <h3
      v-if="!isInline"
      class="text-muted text-xs font-semibold tracking-wide uppercase"
    >
      {{ title }}
    </h3>
    <DmsRowButton
      v-for="category in ctx.categories.value"
      :key="category.id"
      role="checkbox"
      :aria-checked="isShown(category)"
      :aria-label="countLabel(category)"
      :data-calendar-category="category.id"
      :class="[
        '-mx-1.5 flex w-auto min-w-0 items-center gap-2 rounded-md px-1.5 py-1 text-start text-sm',
        !isShown(category) && 'text-dimmed',
      ]"
      @click="ctx.toggleCategory(category.id)"
    >
      <span
        class="border-thick grid size-3.5 shrink-0 place-items-center rounded-sm"
        :style="swatchStyle(category)"
        aria-hidden="true"
      >
        <UIcon
          v-if="isShown(category)"
          name="i-ph-check-bold"
          class="size-2.5"
        />
      </span>
      <UIcon
        v-if="category.icon"
        :name="category.icon"
        class="text-muted size-4 shrink-0"
      />
      <span class="min-w-0 flex-1 truncate">
        {{ processText(category.label) }}
      </span>
      <span class="text-dimmed font-label text-xs tabular-nums">
        {{ countOf(category) }}
      </span>
    </DmsRowButton>
  </section>
</template>
