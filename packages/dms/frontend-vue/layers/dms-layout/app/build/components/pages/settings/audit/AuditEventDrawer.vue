<script setup lang="ts">
import { computed } from "vue";
import { regionalDateTimeFormat } from "#dms-core/app/utils/regional";
import { type AuditEventChange, auditValueLines } from "./auditValueLines";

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
}

const props = defineProps<{ rowData?: AuditEventRow }>();

const { t, locale } = useI18n();
const { processI18n } = useTranslation();

const TEXTS = "page.settings.audit_log";

const row = computed<AuditEventRow>(() => props.rowData ?? {});
const changes = computed(() =>
  (row.value.changes ?? []).map((change) => ({
    ...change,
    lines: auditValueLines(change, locale.value),
  })),
);
const heading = computed(() =>
  t(
    row.value.action === "delete"
      ? `${TEXTS}.details.deleted_values`
      : `${TEXTS}.details.changes`,
  ),
);
const valuesNotRecorded = computed(
  () =>
    changes.value.length > 0 &&
    changes.value.every(
      (change) => change.lines.length === 0 && change.kind !== "secret",
    ),
);

const when = computed(() => {
  const at = row.value.at;
  if (!at) return "";
  const date = new Date(at);
  return Number.isNaN(date.getTime())
    ? at
    : regionalDateTimeFormat(locale.value, {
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
      <h3 class="text-highlighted text-sm font-semibold" data-audit-heading>
        {{ heading }}
      </h3>
      <p v-if="changes.length === 0" class="text-muted text-sm">
        {{ t(`${TEXTS}.details.no_changes`) }}
      </p>
      <ul v-else class="flex flex-col gap-2">
        <li
          v-for="change in changes"
          :key="change.field"
          class="border-default border-thin rounded-md p-2 text-sm"
          data-audit-change
        >
          <div class="text-highlighted font-label text-xs" data-audit-field>
            {{ change.field }}
          </div>
          <div
            v-for="line in change.lines"
            :key="line.language ?? ''"
            class="mt-1 flex flex-wrap items-center gap-2"
            data-audit-line
          >
            <span
              v-if="line.language"
              class="text-dimmed font-label text-xs uppercase"
              data-audit-language
            >
              {{ line.language }}
            </span>
            <span
              v-if="line.before !== undefined"
              class="break-all"
              :class="
                line.after === undefined
                  ? 'text-default'
                  : 'text-muted line-through'
              "
              data-audit-before
            >
              {{ line.before }}
            </span>
            <UIcon
              v-if="line.before !== undefined && line.after !== undefined"
              name="i-ph-arrow-right"
              class="text-dimmed size-3.5"
            />
            <span
              v-if="line.after !== undefined"
              class="text-default break-all"
              data-audit-after
            >
              {{ line.after }}
            </span>
          </div>
          <p
            v-if="change.kind === 'secret'"
            class="text-dimmed mt-1 text-xs"
            data-audit-secret
          >
            {{ t(`${TEXTS}.details.secret`) }}
          </p>
        </li>
      </ul>
      <p v-if="valuesNotRecorded" class="text-dimmed text-xs">
        {{ t(`${TEXTS}.details.values_not_recorded`) }}
      </p>
    </section>
  </div>
</template>
