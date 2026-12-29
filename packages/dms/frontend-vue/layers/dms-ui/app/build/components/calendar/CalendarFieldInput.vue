<script setup lang="ts">
import { isNumber, isString } from "#dms-core/app/utils/type-check";
import { computed, type Component } from "vue";
import { publicComponent } from "../../registry/publicComponent";
import {
  readMoment,
  type CalendarFormField,
  type CalendarFormValueField,
} from "../../composables/calendar/calendarForm";
import type { CalendarPatchValue } from "../../composables/calendar/calendarPatchFields";
import { MINUTE_MS } from "../../composables/calendar/calendarTime";
import type { CalendarValueFieldKind } from "../../../types/calendar.generated";
import { useComposedText } from "#dms-core/app/composables/translation/useComposedText";

/**
 * The input of a details form field: the start and end (and every
 * `datetime` field) as a day from the date picker and a time from the DMS
 * time input, a `relation` field as the DMS relation picker over its route
 * (it holds the id of the record, `null` once it is cleared), every other kind
 * as the DMS input of that kind (text, longText, boolean, date, select,
 * richText).
 */
interface CalendarFieldInputProps {
  field: CalendarFormField;
  modelValue: CalendarPatchValue;
  id?: string;
  invalid?: boolean;
  /** The event is all-day: start and end show their day only. */
  allDay?: boolean;
}

const props = withDefaults(defineProps<CalendarFieldInputProps>(), {
  id: undefined,
  invalid: false,
  allDay: false,
});
const emit = defineEmits<{
  "update:modelValue": [value: CalendarPatchValue];
}>();
const { t } = useI18n();
const { processText } = useComposedText();

const DRAWER_TEXT_ROWS = 4;
const MAX_TEXT_ROWS = 12;

interface FieldEditorItem {
  label: string;
  value: string;
  icon?: string;
}

type FieldEditorOption = number | boolean | readonly FieldEditorItem[];

interface FieldEditor {
  component: Component;
  options: (
    field: CalendarFormValueField,
  ) => Readonly<Record<string, FieldEditorOption>>;
}

type EditedKind = Exclude<CalendarValueFieldKind, "datetime">;

const EDITORS: Record<EditedKind, FieldEditor> = {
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
      ...(field.multiple && { multiple: true }),
    }),
  },
  richText: { component: publicComponent("DmsRichText"), options: () => ({}) },
};

const RelationInput = publicComponent("DmsInputRelation");

/** What the relation picker emits: the id picked, a list of them, or `undefined` once the pick is cleared. */
type RelationPick = string | number | unknown[] | undefined;

const setRelation = (pick: RelationPick) => {
  emit("update:modelValue", isString(pick) || isNumber(pick) ? pick : null);
};

const isMoment = computed(() => props.field.kind === "datetime");
const editor = computed(() => {
  const { field } = props;
  if (field.kind === "datetime" || field.kind === "relation") return undefined;
  const { component, options } = EDITORS[field.kind];
  return { component, options: options(field) };
});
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
const timeLabel = computed(() => {
  if (props.field.id === "start") return t("dms.calendar.form.start_time");
  if (props.field.id === "end") return t("dms.calendar.form.end_time");
  return `${processText(props.field.label)} – ${t("dms.calendar.form.time")}`;
});
</script>

<template>
  <div v-if="isMoment" class="flex flex-wrap gap-2">
    <DmsDatePicker
      :id="props.id"
      class="min-w-36 flex-1"
      :model-value="moment.day || undefined"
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
  <Suspense v-else-if="props.field.kind === 'relation'">
    <RelationInput
      :id="props.id"
      class="w-full"
      :model-value="props.modelValue"
      :search-url="props.field.relation.searchUrl"
      :key-mapping="props.field.relation.keyMapping"
      :placeholder="
        props.field.placeholder
          ? processText(props.field.placeholder)
          : undefined
      "
      :color="props.invalid ? 'error' : undefined"
      :highlight="props.invalid || undefined"
      @update:model-value="setRelation"
    />
    <template #fallback>
      <USkeleton class="h-8 w-full" />
    </template>
  </Suspense>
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
    v-bind="editor.options"
    @update:model-value="emit('update:modelValue', $event)"
  />
</template>
