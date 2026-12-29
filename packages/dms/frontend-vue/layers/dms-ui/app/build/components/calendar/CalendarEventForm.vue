<script setup lang="ts">
import { computed, ref } from "vue";
import CalendarFieldInput from "./CalendarFieldInput.vue";
import {
  formError,
  type CalendarFormField,
  type CalendarFormValues,
} from "../../composables/calendar/calendarForm";
import type { CalendarPatchValue } from "../../composables/calendar/calendarPatchFields";
import {
  CALENDAR_FORM_REFUSED,
  type CalendarDetailsApi,
} from "../../composables/calendar/useCalendarDetails";
import { useComposedText } from "#dms-core/app/composables/translation/useComposedText";

/**
 * The form of an event: the built-in fields and the block's own `fields`,
 * each with its label and the error the form model gives it (the route's
 * refusal under the field it names). Saving hands the values to the details
 * (`details.save`), which places one `create` or `update` change.
 */
interface CalendarEventFormProps {
  details: CalendarDetailsApi;
  /** Ids prefix, unique per open form. */
  formId: string;
}

const props = defineProps<CalendarEventFormProps>();
const { t } = useI18n();
const { processText } = useComposedText();

const values = ref<CalendarFormValues>(props.details.initialValues());
const inputId = (field: CalendarFormField) => `${props.formId}-${field.id}`;
const errorOf = (field: CalendarFormField) => {
  const error = formError(props.details.errors.value, field.id);
  return error ? processText(error) : "";
};
const setValue = (field: CalendarFormField, value: CalendarPatchValue) => {
  values.value = props.details.pick(field.id, value, values.value);
};
const refusal = computed(() => {
  const error = formError(props.details.errors.value, CALENDAR_FORM_REFUSED);
  return error ? processText(error) : "";
});
const isAllDay = computed(() => Boolean(values.value.allDay));
</script>

<template>
  <form
    class="flex flex-col gap-4"
    novalidate
    data-calendar-event-form
    @submit.prevent="props.details.save(values)"
  >
    <UFormField
      v-for="field in props.details.fields.value"
      :key="field.id"
      :label="processText(field.label)"
      :required="field.required"
      :error="errorOf(field) || undefined"
      :name="field.id"
      :data-calendar-field="field.id"
    >
      <CalendarFieldInput
        :id="inputId(field)"
        :field="field"
        :model-value="values[field.id]"
        :all-day="isAllDay"
        :invalid="Boolean(errorOf(field))"
        @update:model-value="setValue(field, $event)"
      />
    </UFormField>
    <p
      v-if="refusal"
      class="text-error text-sm"
      role="alert"
      data-calendar-form-refused
    >
      {{ refusal }}
    </p>
    <div class="flex justify-end gap-2 pt-1">
      <UButton
        color="neutral"
        variant="outline"
        :label="t('dms.calendar.details.cancel')"
        @click="props.details.cancel()"
      />
      <UButton
        type="submit"
        :loading="props.details.saving.value"
        :label="
          props.details.isNew.value
            ? t('dms.calendar.details.create')
            : t('dms.calendar.details.save')
        "
        data-calendar-form-save
      />
    </div>
  </form>
</template>
