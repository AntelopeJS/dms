<script setup lang="ts">
import { computed } from "vue";
import type { AgendaPaint } from "../../composables/agenda/agendaModel";
import type { AgendaDragPreview } from "../../composables/agenda/agendaDragModel";
import { useAgendaContext } from "../../composables/agenda/useAgenda";
import { agendaPaint } from "../../composables/agenda/agendaPaint";
import { lastDayOf } from "../../composables/agenda/agendaDragBasics";
import { zonedDayKey } from "../../composables/agenda/agendaTime";

/**
 * A see-through event filling the box its view places it in: where the drag
 * would put it (its colours and the new time).
 */
interface AgendaGhostProps {
  preview: AgendaDragPreview | null;
}

const props = defineProps<AgendaGhostProps>();

const ctx = useAgendaContext();
const { t } = useI18n();

const dragged = computed(() => {
  const key = props.preview?.occurrenceKey;
  return key
    ? ctx.occurrences.value.find((occurrence) => occurrence.key === key)
    : undefined;
});

const paint = computed<AgendaPaint>(() => {
  if (dragged.value) return dragged.value.paint;
  const calendar = ctx.calendars.value.find(
    (candidate) => !ctx.hiddenCalendars.value.has(candidate.id),
  );
  return agendaPaint(calendar?.color);
});

const title = computed(
  () => dragged.value?.event.title ?? t("dms.agenda.grid.new_event"),
);

const when = computed(() => {
  const preview = props.preview;
  if (!preview) return "";
  if (!preview.allDay) return ctx.format.timeRange(preview.start, preview.end);
  const timeZone = ctx.options.value.timeZone;
  const first = zonedDayKey(preview.start, timeZone);
  const last = lastDayOf(preview, timeZone);
  return first === last
    ? ctx.format.day(first, "medium")
    : t("dms.agenda.grid.day_range", {
        start: ctx.format.day(first, "medium"),
        end: ctx.format.day(last, "medium"),
      });
});

const style = computed(() => ({
  "--agenda-tint": paint.value.background,
  "--agenda-bar": paint.value.bar,
  "--agenda-ink": paint.value.text,
}));
</script>

<template>
  <div
    aria-hidden="true"
    class="pointer-events-none relative"
    :style="style"
    data-agenda-ghost
  >
    <div
      class="border-thick flex size-full min-w-0 flex-col overflow-hidden rounded-md border-dashed border-(--agenda-bar) bg-(--agenda-tint) px-1.5 py-0.5 text-xs leading-tight text-(--agenda-ink) shadow-md"
    >
      <span class="min-w-0 truncate font-medium">{{ title }}</span>
      <span v-if="when" class="truncate tabular-nums opacity-80">
        {{ when }}
      </span>
    </div>
  </div>
</template>
