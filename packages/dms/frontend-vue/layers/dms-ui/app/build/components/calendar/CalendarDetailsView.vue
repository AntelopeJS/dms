<script setup lang="ts">
import { isString } from "#dms-core/app/utils/type-check";
import { computed } from "vue";
import type {
  CalendarContext,
  CalendarOccurrence,
} from "../../composables/calendar/calendarModel";
import type { CalendarDetailsApi } from "../../composables/calendar/useCalendarDetails";
import {
  fieldsWithValues,
  formText,
  storedEpoch,
  type CalendarFormField,
} from "../../composables/calendar/calendarForm";
import {
  dataValue,
  type CalendarPatchValue,
} from "../../composables/calendar/calendarPatchFields";
import { zonedDayKey } from "../../composables/calendar/calendarTime";
import CalendarRelationValue from "./CalendarRelationValue.vue";
import type { CalendarEventActionSerialized } from "../../../types/calendar.generated";
import { useComposedText } from "#dms-core/app/composables/translation/useComposedText";
import { publicComponent } from "../../registry/publicComponent";

/**
 * The read view of an event: when, its category, place and resources, its description
 * (HTML sanitized as a rich text display does), the custom fields, its
 * badges, then its actions, Edit and Delete.
 */
interface CalendarDetailsViewProps {
  ctx: CalendarContext;
  details: CalendarDetailsApi;
  occurrence: CalendarOccurrence;
}

const props = defineProps<CalendarDetailsViewProps>();

const DisplayRichText = publicComponent("DmsDisplayRichText");
const { t } = useI18n();
const { processText } = useComposedText();

const HTML_PATTERN = /<[a-z][\s\S]*>/i;

const event = computed(() => props.occurrence.event);
const format = computed(() => props.ctx.format);
const when = computed(() => {
  const { startDay, endDay, allDay, start, end } = props.occurrence;
  const day = format.value.day;
  const sameDay = startDay === endDay;
  if (allDay)
    return sameDay
      ? day(startDay, "long")
      : `${day(startDay, "medium")} – ${day(endDay, "medium")}`;
  if (sameDay)
    return `${day(startDay, "long")} · ${format.value.timeRange(start, end)}`;
  return `${day(startDay, "medium")} ${format.value.time(start)} – ${day(format.value.dayOf(end), "medium")} ${format.value.time(end)}`;
});
const resourceNames = computed(() =>
  props.occurrence.resourceIds
    .flatMap((id) =>
      props.ctx.resources.value.filter((resource) => resource.id === id),
    )
    .map((resource) => processText(resource.label))
    .join(", "),
);
const category = computed(() => props.occurrence.category);
const description = computed(() => event.value.description ?? "");
const isHtml = computed(() => HTML_PATTERN.test(description.value));
const values = computed(() => event.value.data ?? {});
const customFields = computed(() =>
  fieldsWithValues(
    props.details.fields.value.filter((field) => !field.builtIn),
    values.value,
  ),
);
const textOf = (field: CalendarFormField): string => {
  const value: CalendarPatchValue = dataValue(values.value, field.id);
  const { timeZone } = props.ctx.options.value;
  if (field.kind === "datetime") {
    const epoch = isString(value) ? storedEpoch(value, timeZone) : null;
    if (epoch === null) return formText(value);
    const day = zonedDayKey(epoch, timeZone);
    return `${format.value.day(day, "medium")} · ${format.value.time(epoch)}`;
  }
  if (field.kind === "date" && isString(value))
    return format.value.day(value, "medium");
  if (field.kind === "boolean")
    return t(
      value === true ? "dms.calendar.details.yes" : "dms.calendar.details.no",
    );
  if (field.kind === "select") {
    const option = field.options.find((item) => item.value === value);
    return option ? processText(option.label) : formText(value);
  }
  return formText(value);
};
const actions = computed(() => props.details.actionsOf(props.occurrence));
const actionColor = (action: CalendarEventActionSerialized) =>
  action.tone ?? "neutral";
const statusLabel = computed(() =>
  event.value.status && event.value.status !== "confirmed"
    ? t(`dms.calendar.details.status_${event.value.status}`)
    : "",
);
</script>

<template>
  <div class="flex flex-col gap-4" data-calendar-details-view>
    <div class="flex flex-col gap-2">
      <div class="flex flex-wrap items-center gap-1.5">
        <span
          v-if="category"
          class="text-default rounded-pill inline-flex items-center gap-1.5 px-2 py-0.5 text-xs font-medium"
          :style="{ backgroundColor: props.occurrence.paint.background }"
          data-calendar-details-category
        >
          <span
            class="rounded-pill size-2"
            :style="{ backgroundColor: props.occurrence.paint.bar }"
            aria-hidden="true"
          />
          {{ processText(category.label) }}
        </span>
        <UBadge
          v-if="statusLabel"
          color="neutral"
          variant="outline"
          size="sm"
          :label="statusLabel"
        />
        <UBadge
          v-if="props.occurrence.recurring"
          color="neutral"
          variant="soft"
          size="sm"
          icon="i-ph-repeat"
          :label="t('dms.calendar.details.recurring')"
        />
        <UBadge
          v-for="(badge, index) in event.badges ?? []"
          :key="index"
          :color="badge.tone ?? 'neutral'"
          :icon="badge.icon"
          variant="soft"
          size="sm"
          :label="processText(badge.label)"
        />
      </div>
      <p v-if="event.subtitle" class="text-muted text-sm">
        {{ event.subtitle }}
      </p>
    </div>

    <dl class="grid grid-cols-[auto_1fr] items-start gap-x-3 gap-y-2.5 text-sm">
      <dt class="text-muted pt-0.5">
        <UIcon name="i-ph-clock" class="size-4" />
        <span class="sr-only">{{ t("dms.calendar.details.when") }}</span>
      </dt>
      <dd class="text-default" data-calendar-details-when>{{ when }}</dd>
      <template v-if="event.location">
        <dt class="text-muted pt-0.5">
          <UIcon name="i-ph-map-pin" class="size-4" />
          <span class="sr-only">{{ t("dms.calendar.form.location") }}</span>
        </dt>
        <dd class="text-default">{{ event.location }}</dd>
      </template>
      <template v-if="resourceNames">
        <dt class="text-muted pt-0.5">
          <UIcon name="i-ph-users" class="size-4" />
          <span class="sr-only">{{ t("dms.calendar.form.resourceIds") }}</span>
        </dt>
        <dd class="text-default" data-calendar-details-resources>
          {{ resourceNames }}
        </dd>
      </template>
    </dl>

    <DisplayRichText v-if="isHtml" :model-value="description" />
    <p v-else-if="description" class="text-default text-sm whitespace-pre-line">
      {{ description }}
    </p>

    <dl v-if="customFields.length" class="flex flex-col gap-2.5 text-sm">
      <div
        v-for="field in customFields"
        :key="field.id"
        class="grid grid-cols-[minmax(7rem,auto)_1fr] gap-3"
        :data-calendar-details-field="field.id"
      >
        <dt class="text-muted">{{ processText(field.label) }}</dt>
        <dd class="min-w-0">
          <DisplayRichText
            v-if="field.kind === 'richText'"
            :model-value="formText(dataValue(values, field.id))"
          />
          <CalendarRelationValue
            v-else-if="field.kind === 'relation'"
            :relation="field.relation"
            :record-id="formText(dataValue(values, field.id))"
          />
          <span v-else class="text-default whitespace-pre-line">
            {{ textOf(field) }}
          </span>
        </dd>
      </div>
    </dl>

    <div
      v-if="
        actions.length ||
        props.details.canEdit.value ||
        props.details.canDelete.value
      "
      class="border-default border-t-thin flex flex-wrap items-center gap-2 pt-3"
    >
      <UButton
        v-for="action in actions"
        :key="action.id"
        size="sm"
        variant="outline"
        :color="actionColor(action)"
        :icon="action.icon"
        :label="processText(action.label)"
        :data-calendar-event-action="action.id"
        @click="props.details.runAction(action, props.occurrence)"
      />
      <span class="flex-1" />
      <UButton
        v-if="props.details.canDelete.value"
        size="sm"
        color="error"
        variant="ghost"
        icon="i-ph-trash"
        :label="t('dms.calendar.details.delete')"
        @click="props.details.remove()"
      />
      <UButton
        v-if="props.details.canEdit.value"
        size="sm"
        icon="i-ph-pencil-simple"
        :label="t('dms.calendar.details.edit')"
        data-calendar-details-edit
        @click="props.details.edit()"
      />
    </div>
  </div>
</template>
