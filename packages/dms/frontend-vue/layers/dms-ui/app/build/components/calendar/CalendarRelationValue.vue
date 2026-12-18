<script setup lang="ts">
import { ref, watch } from "vue";
import {
  relationRowLabel,
  relationRowValue,
  useRelationRows,
} from "../../composables/data-types/relationRows";
import type { CalendarRelation } from "../../../types/calendar.generated";

/**
 * The record a `relation` field holds, named in the read view: the label of
 * its row, read from the field's route with `?ids=`. A record the route does
 * not answer (deleted, out of reach) reads "Not found", with its id as the
 * title.
 */
interface CalendarRelationValueProps {
  relation: CalendarRelation;
  /** The id of the record the event keeps. */
  recordId: string;
}

const props = defineProps<CalendarRelationValueProps>();
const { t } = useI18n();
const { readRelationRows } = useRelationRows();

type RecordName =
  | { state: "reading" }
  | { state: "known"; label: string }
  | { state: "missing" };

const name = ref<RecordName>({ state: "reading" });

async function readName(): Promise<RecordName> {
  const source = {
    searchUrl: props.relation.searchUrl,
    keyMapping: props.relation.keyMapping,
  };
  const rows = await readRelationRows(source, [props.recordId]);
  const row = rows.find(
    (candidate) =>
      String(relationRowValue(source, candidate)) === props.recordId,
  );
  const label = row ? relationRowLabel(source, row) : undefined;
  return label === undefined || label === null
    ? { state: "missing" }
    : { state: "known", label: String(label) };
}

watch(
  () => [props.relation.searchUrl, props.recordId],
  async () => {
    const read = props.recordId;
    name.value = { state: "reading" };
    const answer = await readName();
    if (read === props.recordId) name.value = answer;
  },
  { immediate: true },
);
</script>

<template>
  <span
    v-if="name.state === 'known'"
    class="text-default"
    data-calendar-relation-label
  >
    {{ name.label }}
  </span>
  <span
    v-else-if="name.state === 'missing'"
    class="text-muted"
    :title="props.recordId"
    data-calendar-relation-missing
  >
    {{ t("dms.form.relation.not_found") }}
  </span>
  <span
    v-else
    class="sr-only"
    aria-busy="true"
    data-calendar-relation-reading
  />
</template>
