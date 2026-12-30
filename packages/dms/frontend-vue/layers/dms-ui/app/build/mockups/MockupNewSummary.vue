<script setup lang="ts">
import { computed, onBeforeUnmount, shallowReactive, watch } from "vue";
import type { ProposedScreen } from "./database/analysis";
import {
  csvDimensions,
  isImageFile,
  receivedChecks,
  type ReceivedDatabase,
} from "./newMockupSummary";
import { extensionOf, formatReferenceSize } from "./references";

/**
 * The "What the AI will receive" column of the New mockup page, from the form
 * alone: whether the title, the request, the files and the database are
 * ready, then a preview of the images, the documents (the rows and columns
 * of a CSV) and the ticked tables by the names the request gives them, each
 * with its field count and links.
 */
const props = defineProps<{
  title: string;
  description: string;
  files: readonly File[];
  database: ReceivedDatabase;
  tables: readonly ProposedScreen[];
}>();

const { t } = useI18n();
const PREFIX = "dms.mockup.new_received";
const SHEET_EXTENSIONS: readonly string[] = ["csv", "xls", "xlsx"];

const imageUrls = shallowReactive(new Map<File, string>());
const csvNotes = shallowReactive(new Map<File, string>());

const checks = computed(() =>
  receivedChecks({
    title: props.title,
    description: props.description,
    files: props.files,
    database: props.database,
  }),
);
const images = computed(() => props.files.filter(isImageFile));
const documents = computed(() =>
  props.files.filter((file) => !isImageFile(file)),
);
async function readCsv(file: File): Promise<void> {
  let note: string;
  try {
    const { rows, columns } = csvDimensions(await file.text());
    note = t(`${PREFIX}.csv_dimensions`, {
      rows: t(`${PREFIX}.csv_rows`, { count: rows }, rows),
      columns: t(`${PREFIX}.csv_columns`, { count: columns }, columns),
    });
  } catch {
    return;
  }
  if (props.files.includes(file)) csvNotes.set(file, note);
}

watch(
  () => props.files,
  (files) => {
    for (const [file, url] of imageUrls) {
      if (files.includes(file)) continue;
      URL.revokeObjectURL(url);
      imageUrls.delete(file);
    }
    for (const file of csvNotes.keys()) {
      if (!files.includes(file)) csvNotes.delete(file);
    }
    for (const file of files) {
      if (isImageFile(file) && !imageUrls.has(file)) {
        imageUrls.set(file, URL.createObjectURL(file));
      } else if (extensionOf(file.name) === "csv" && !csvNotes.has(file)) {
        void readCsv(file);
      }
    }
  },
  { immediate: true },
);

onBeforeUnmount(() => {
  for (const url of imageUrls.values()) URL.revokeObjectURL(url);
});
</script>

<template>
  <aside
    class="border-default bg-elevated border-thin space-y-5 rounded-md p-5"
    data-dms-mockup-new-summary
  >
    <h2 class="text-highlighted text-base font-semibold">
      {{ t(`${PREFIX}.title`) }}
    </h2>
    <ul class="divide-default divide-y-thin text-sm">
      <li
        v-for="check in checks"
        :key="check.part"
        class="flex items-center justify-between gap-3 py-2"
        :data-dms-mockup-new-summary-part="check.part"
        :data-dms-mockup-new-summary-status="check.status"
      >
        <span class="text-default">
          {{ t(`${PREFIX}.part_${check.part}`) }}
        </span>
        <UBadge
          :color="check.status === 'ready' ? 'success' : 'neutral'"
          variant="soft"
          size="sm"
        >
          {{ t(`${PREFIX}.status_${check.status}`) }}
        </UBadge>
      </li>
    </ul>

    <section v-if="images.length" data-dms-mockup-new-summary-images>
      <h3 class="text-muted mb-2 text-xs">{{ t(`${PREFIX}.images`) }}</h3>
      <ul class="grid grid-cols-2 gap-2 sm:grid-cols-3">
        <li
          v-for="(file, index) in images"
          :key="`${index}:${file.name}`"
          class="border-default border-thin overflow-hidden rounded-md"
          data-dms-mockup-new-summary-image
        >
          <img
            :src="imageUrls.get(file)"
            alt=""
            class="h-20 w-full object-cover object-top"
          />
          <p class="flex justify-between gap-2 px-2 py-1 text-xs">
            <span class="text-default truncate">{{ file.name }}</span>
            <span class="text-muted shrink-0 tabular-nums">
              {{ formatReferenceSize(file.size) }}
            </span>
          </p>
        </li>
      </ul>
    </section>

    <section v-if="documents.length" data-dms-mockup-new-summary-documents>
      <h3 class="text-muted mb-2 text-xs">{{ t(`${PREFIX}.documents`) }}</h3>
      <ul class="space-y-2">
        <li
          v-for="(file, index) in documents"
          :key="`${index}:${file.name}`"
          class="border-default border-thin flex items-center gap-3 rounded-md px-3 py-2 text-sm"
          data-dms-mockup-new-summary-document
        >
          <UIcon
            :name="
              SHEET_EXTENSIONS.includes(extensionOf(file.name))
                ? 'i-lucide-file-spreadsheet'
                : 'i-lucide-file-text'
            "
            class="text-muted size-5 shrink-0"
          />
          <span class="min-w-0 flex-1">
            <span class="text-default block truncate">{{ file.name }}</span>
            <span class="text-muted block text-xs">
              {{ csvNotes.get(file) ?? formatReferenceSize(file.size) }}
            </span>
          </span>
        </li>
      </ul>
    </section>

    <section v-if="tables.length" data-dms-mockup-new-summary-tables>
      <h3 class="text-muted mb-2 text-xs">{{ t(`${PREFIX}.tables`) }}</h3>
      <ul class="grid gap-2 sm:grid-cols-2">
        <li
          v-for="table in tables"
          :key="table.relation"
          class="border-default border-thin min-w-0 rounded-md px-3 py-2 text-xs"
          :data-dms-mockup-new-summary-table="table.relation"
        >
          <p class="text-highlighted truncate text-sm font-medium">
            {{ table.relation }}
          </p>
          <p class="text-muted">
            {{ t(`${PREFIX}.fields`, { count: table.fields }, table.fields) }}
          </p>
          <p v-if="table.links.length" class="text-muted">
            {{ t(`${PREFIX}.links`, { tables: table.links.join(", ") }) }}
          </p>
        </li>
      </ul>
    </section>
  </aside>
</template>
