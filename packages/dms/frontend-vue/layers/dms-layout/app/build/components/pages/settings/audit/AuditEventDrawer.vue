<script setup lang="ts">
import { computed } from "vue";
import { isString } from "#dms-core/app/utils/type-check";

type JsonValue =
  string | number | boolean | null | JsonValue[] | { [key: string]: JsonValue };

interface AuditEventChange {
  field: string;
  before?: JsonValue;
  after?: JsonValue;
}

/** The audit log's row an audit event drawer shows. */
interface AuditEventRow {
  tableTitle?: string;
  table?: string;
  recordId?: string;
  recordUrl?: string;
  action?: string;
  actionId?: string;
  outcome?: string;
  actor?: string;
  actorKind?: string;
  surface?: string;
  client?: string;
  ip?: string;
  at?: string;
  changes?: AuditEventChange[];
  hasValues?: boolean;
}

const props = defineProps<{ rowData?: AuditEventRow }>();

const { t, locale } = useI18n();
const { processI18n } = useTranslation();

const TEXTS = "page.settings.audit_log";

const row = computed<AuditEventRow>(() => props.rowData ?? {});
const changes = computed(() => row.value.changes ?? []);

const when = computed(() => {
  const at = row.value.at;
  if (!at) return "";
  const date = new Date(at);
  return Number.isNaN(date.getTime())
    ? at
    : new Intl.DateTimeFormat(locale.value, {
        dateStyle: "medium",
        timeStyle: "medium",
      }).format(date);
});

const facts = computed(() =>
  [
    { label: t(`${TEXTS}.columns.at`), value: when.value },
    { label: t(`${TEXTS}.columns.action_id`), value: row.value.actionId ?? "" },
    {
      label: t(`${TEXTS}.columns.actor`),
      value: row.value.actor ? processI18n(row.value.actor) : "",
    },
    {
      label: t(`${TEXTS}.columns.actor_kind`),
      value: row.value.actorKind
        ? t(`${TEXTS}.kind.${row.value.actorKind}`)
        : "",
    },
    {
      label: t(`${TEXTS}.columns.surface`),
      value: row.value.surface
        ? t(`${TEXTS}.surface.${row.value.surface}`)
        : "",
    },
    { label: t(`${TEXTS}.columns.client`), value: row.value.client ?? "" },
    { label: t(`${TEXTS}.columns.ip`), value: row.value.ip ?? "" },
    {
      label: t(`${TEXTS}.columns.table`),
      value: row.value.tableTitle ? processI18n(row.value.tableTitle) : "",
    },
    { label: t(`${TEXTS}.columns.record`), value: row.value.recordId ?? "" },
  ].filter((fact) => fact.value !== ""),
);

function written(value: JsonValue | undefined): string {
  if (value === undefined || value === null || value === "") return "—";
  return isString(value) ? value : JSON.stringify(value);
}

function hasValues(change: AuditEventChange): boolean {
  return change.before !== undefined || change.after !== undefined;
}
</script>

<template>
  <div class="flex flex-col gap-6 p-4" data-audit-event-drawer>
    <div class="flex flex-wrap items-center gap-2">
      <UBadge
        v-if="row.action"
        color="neutral"
        variant="subtle"
        :label="t(`${TEXTS}.action.${row.action}`)"
      />
      <UBadge
        v-if="row.outcome"
        color="warning"
        variant="subtle"
        :label="t(`${TEXTS}.outcome.${row.outcome}`)"
        data-audit-outcome
      />
      <span class="text-highlighted font-medium">
        {{ row.tableTitle ? processI18n(row.tableTitle) : row.table }}
      </span>
      <ULink
        v-if="row.recordUrl"
        :to="row.recordUrl"
        class="ms-auto text-sm"
        data-audit-record-link
      >
        {{ t(`${TEXTS}.details.open_record`) }}
      </ULink>
    </div>

    <dl class="grid grid-cols-[max-content_1fr] gap-x-4 gap-y-2 text-sm">
      <template v-for="fact in facts" :key="fact.label">
        <dt class="text-muted">{{ fact.label }}</dt>
        <dd class="text-default min-w-0 break-words">{{ fact.value }}</dd>
      </template>
    </dl>

    <section class="flex flex-col gap-2">
      <h3 class="text-highlighted text-sm font-semibold">
        {{ t(`${TEXTS}.details.changes`) }}
      </h3>
      <p v-if="changes.length === 0" class="text-muted text-sm">
        {{ t(`${TEXTS}.details.no_changes`) }}
      </p>
      <ul v-else class="flex flex-col gap-2">
        <li
          v-for="change in changes"
          :key="change.field"
          class="border-default rounded-md border p-2 text-sm"
          data-audit-change
        >
          <div class="text-highlighted font-mono text-xs" data-audit-field>
            {{ change.field }}
          </div>
          <div
            v-if="hasValues(change)"
            class="mt-1 flex flex-wrap items-center gap-2"
          >
            <span class="text-muted break-all line-through" data-audit-before>
              {{ written(change.before) }}
            </span>
            <UIcon name="i-ph-arrow-right" class="text-dimmed size-3.5" />
            <span class="text-default break-all" data-audit-after>
              {{ written(change.after) }}
            </span>
          </div>
        </li>
      </ul>
      <p
        v-if="changes.length > 0 && !row.hasValues"
        class="text-dimmed text-xs"
      >
        {{ t(`${TEXTS}.details.values_not_recorded`) }}
      </p>
    </section>
  </div>
</template>
