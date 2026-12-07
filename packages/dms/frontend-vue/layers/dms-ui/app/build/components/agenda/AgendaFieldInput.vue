<script setup lang="ts">
import { isNumber, isString } from "#dms-core/app/utils/type-check";
import { computed, type Component } from "vue";
import { publicComponent } from "../../registry/publicComponent";
import {
  readMoment,
  type AgendaFormField,
  type AgendaFormValue,
} from "../../composables/agenda/agendaForm";
import { MINUTE_MS } from "../../composables/agenda/agendaTime";
import type { AgendaFieldKind } from "../../../types/full-agenda.generated";
import { useComposedText } from "#dms-core/app/composables/translation/useComposedText";

/**
 * The input of a details form field: the start and end (and every
 * `datetime` field) as a day from the date picker and a time from the DMS
 * time input, every other kind as the DMS input of that kind (text, longText,
 * boolean, date, select, richText).
 */
interface AgendaFieldInputProps {
  field: AgendaFormField;
  modelValue: AgendaFormValue;
  id?: string;
  invalid?: boolean;
  /** The event is all-day: start and end show their day only. */
  allDay?: boolean;
}

const props = withDefaults(defineProps<AgendaFieldInputProps>(), {
  id: undefined,
  invalid: false,
  allDay: false,
});
const emit = defineEmits<{ "update:modelValue": [value: AgendaFormValue] }>();
const { t } = useI18n();
const { processText } = useComposedText();

const DRAWER_TEXT_ROWS = 4;
const MAX_TEXT_ROWS = 12;

/** An entry of a select, as the DMS select lists it. */
interface FieldEditorItem {
  label: string;
  value: string;
  icon?: string;
}

/** A prop an editor takes from its field: a size, a flag, the items of a select. */
type FieldEditorOption = number | boolean | readonly FieldEditorItem[];

/** An input of the DMS and the props the field gives it. */
interface FieldEditor {
  component: Component;
  options: (
    field: AgendaFormField,
  ) => Readonly<Record<string, FieldEditorOption>>;
}

const EDITORS: Record<Exclude<AgendaFieldKind, "datetime">, FieldEditor> = {
  text: { component: publicComponent("DmsInputText"), options: () => ({}) },
  longText: {
    component: publicComponent("DmsInputTextarea"),
    options: () => ({
      autoresize: true,
      rows: DRAWER_TEXT_ROWS,
      maxrows: MAX_TEXT_ROWS,
    }),
  },
  boolean: {
    component: publicComponent("DmsInputSwitch"),
    options: () => ({}),
  },
  date: { component: publicComponent("DmsDatePicker"), options: () => ({}) },
  select: {
    component: publicComponent("DmsInputSelect"),
    options: (field) => ({
      items: field.options.map((option) => ({
        label: processText(option.label),
        value: option.value,
        icon: option.icon,
      })),
    }),
  },
  richText: { component: publicComponent("DmsRichText"), options: () => ({}) },
};

const isMoment = computed(() => props.field.kind === "datetime");
const editor = computed(() =>
  props.field.kind === "datetime" ? undefined : EDITORS[props.field.kind],
);
const showsTime = computed(() => !(props.field.builtIn && props.allDay));

const moment = computed(
  () => readMoment(props.modelValue) ?? { day: "", minutes: null },
);
const timeMs = computed(() =>
  moment.value.minutes === null ? null : moment.value.minutes * MINUTE_MS,
);
const setDay = (day: unknown) => {
  emit("update:modelValue", {
    ...moment.value,
    day: isString(day) ? day.slice(0, 10) : "",
  });
};
const setTime = (value: number | null | undefined) => {
  emit("update:modelValue", {
    ...moment.value,
    minutes: isNumber(value) ? Math.round(value / MINUTE_MS) : null,
  });
};
/** The time input's name: "Start time", "End time", else the field's own name with "Time". */
const timeLabel = computed(() => {
  if (props.field.id === "start") return t("dms.agenda.form.start_time");
  if (props.field.id === "end") return t("dms.agenda.form.end_time");
  return `${processText(props.field.label)} – ${t("dms.agenda.form.time")}`;
});
</script>

<template>
  <div v-if="isMoment" class="flex flex-wrap gap-2">
    <DmsDatePicker
      :id="props.id"
      class="min-w-36 flex-1"
      :model-value="moment.day"
      :color="props.invalid ? 'error' : undefined"
      :highlight="props.invalid || undefined"
      @update:model-value="setDay"
    />
    <DmsInputTime
      v-if="showsTime"
      clock
      class="w-24"
      :model-value="timeMs"
      :color="props.invalid ? 'error' : undefined"
      :highlight="props.invalid || undefined"
      :aria-label="timeLabel"
      @update:model-value="setTime"
    />
  </div>
  <Component
    :is="editor?.component"
    v-else-if="editor"
    :id="props.id"
    class="w-full"
    :model-value="props.modelValue"
    :placeholder="
      props.field.placeholder ? processText(props.field.placeholder) : undefined
    "
    :color="props.invalid ? 'error' : undefined"
    :highlight="props.invalid || undefined"
    v-bind="editor.options(props.field)"
    @update:model-value="emit('update:modelValue', $event)"
  />
</template>
