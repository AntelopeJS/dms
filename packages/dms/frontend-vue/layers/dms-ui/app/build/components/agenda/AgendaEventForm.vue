<script setup lang="ts">
import { computed, ref } from "vue";
import AgendaFieldInput from "./AgendaFieldInput.vue";
import {
  formError,
  type AgendaFormField,
  type AgendaFormValue,
  type AgendaFormValues,
} from "../../composables/agenda/agendaForm";
import {
  AGENDA_FORM_REFUSED,
  type AgendaDetailsApi,
} from "../../composables/agenda/useAgendaDetails";
import { useComposedText } from "#dms-core/app/composables/translation/useComposedText";

/**
 * The form of an event: the built-in fields and the block's own `fields`,
 * each with its label and the error the form model gives it (the route's
 * refusal under the field it names). Saving hands the values to the details
 * (`details.save`), which places one `create` or `update` change.
 */
interface AgendaEventFormProps {
  details: AgendaDetailsApi;
  /** Ids prefix, unique per open form. */
  formId: string;
}

const props = defineProps<AgendaEventFormProps>();
const { t } = useI18n();
const { processText } = useComposedText();

const values = ref<AgendaFormValues>(props.details.initialValues());
const inputId = (field: AgendaFormField) => `${props.formId}-${field.id}`;
const errorOf = (field: AgendaFormField) => {
  const error = formError(props.details.errors.value, field.id);
  return error ? processText(error) : "";
};
const setValue = (field: AgendaFormField, value: AgendaFormValue) => {
  values.value = props.details.pick(field.id, value, values.value);
};
const refusal = computed(() => {
  const error = formError(props.details.errors.value, AGENDA_FORM_REFUSED);
  return error ? processText(error) : "";
});
const isAllDay = computed(() => Boolean(values.value.allDay));
const submit = () => props.details.save(values.value);
</script>

<template>
  <form
    class="flex flex-col gap-4"
    novalidate
    data-agenda-event-form
    @submit.prevent="submit"
  >
    <UFormField
      v-for="field in props.details.fields.value"
      :key="field.id"
      :label="processText(field.label)"
      :required="field.required"
      :error="errorOf(field) || undefined"
      :name="field.id"
      :data-agenda-field="field.id"
    >
      <AgendaFieldInput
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
      data-agenda-form-refused
    >
      {{ refusal }}
    </p>
    <div class="flex justify-end gap-2 pt-1">
      <UButton
        color="neutral"
        variant="outline"
        :label="t('dms.agenda.details.cancel')"
        @click="props.details.cancel()"
      />
      <UButton
        type="submit"
        :loading="props.details.saving.value"
        :label="
          props.details.isNew.value
            ? t('dms.agenda.details.create')
            : t('dms.agenda.details.save')
        "
        data-agenda-form-save
      />
    </div>
  </form>
</template>
