<script setup lang="ts">
import { inject, ref } from "vue";
import { DMS_CONTAINER_KEY } from "../../composables/containers/context";
import type { CalendarRecurringScope } from "../../../types/calendar-save.generated";

/**
 * The body of the modal asking which part of a recurring event an edit or a
 * delete applies to: this occurrence, or the whole series. Answers through
 * `success`; Cancel closes the modal with no answer.
 */
interface CalendarRecurringPromptProps {
  kind: "update" | "delete";
  containerId?: string;
  /** The prompt's title and its two choices in the calendar's own words. */
  title: string;
  occurrenceLabel: string;
  occurrenceHint: string;
  seriesLabel: string;
  seriesHint: string;
}

const props = defineProps<CalendarRecurringPromptProps>();
const emit = defineEmits<{ success: [scope: CalendarRecurringScope] }>();
const container = inject(DMS_CONTAINER_KEY, undefined);
const { t } = useI18n();

const scope = ref<CalendarRecurringScope>("occurrence");

interface ScopeChoice {
  value: CalendarRecurringScope;
  label: string;
  description: string;
}

const choices: ScopeChoice[] = [
  {
    value: "occurrence",
    label: props.occurrenceLabel,
    description: props.occurrenceHint,
  },
  {
    value: "series",
    label: props.seriesLabel,
    description: props.seriesHint,
  },
];
</script>

<template>
  <form
    class="flex flex-col gap-4"
    data-calendar-recurring-prompt
    @submit.prevent="emit('success', scope)"
  >
    <URadioGroup
      v-model="scope"
      :items="choices"
      value-key="value"
      variant="card"
      :aria-label="props.title"
    />
    <div class="flex justify-end gap-2">
      <UButton
        color="neutral"
        variant="outline"
        :label="t('dms.calendar.details.cancel')"
        @click="container?.close()"
      />
      <UButton
        type="submit"
        :color="props.kind === 'delete' ? 'error' : 'primary'"
        :label="
          props.kind === 'delete'
            ? t('dms.calendar.details.delete')
            : t('dms.calendar.details.apply')
        "
      />
    </div>
  </form>
</template>
