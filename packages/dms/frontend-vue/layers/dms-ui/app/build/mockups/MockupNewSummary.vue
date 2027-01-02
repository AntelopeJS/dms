<script setup lang="ts">
import {
  computed,
  nextTick,
  onBeforeUnmount,
  shallowReactive,
  watch,
} from "vue";
import type { ProposedScreen } from "./database/analysis";
import {
  csvDimensions,
  isImageFile,
  receivedChecks,
  receivedReadiness,
  type ReceivedDatabase,
} from "./newMockupSummary";
import { extensionOf, formatReferenceSize } from "./references";

/**
 * The "What the AI will receive" column of the New mockup page, from the form
 * alone: a ring with how many of the title, a detailed request, screenshots,
 * documents and a database are ready, a sentence on what to add next and the
 * five checks, then the screenshots, the documents (the rows and columns of a
 * CSV) and the ticked tables by the names the request gives them, each with
 * its field count and links, and what happens next. Each block stays when it
 * is empty, says what the AI does without it, and has a button that leads to
 * the field that fills it (`add-files`, `pick-database`). Each file has its
 * remove button (`remove`).
 */
const props = defineProps<{
  title: string;
  description: string;
  files: readonly File[];
  database: ReceivedDatabase;
  tables: readonly ProposedScreen[];
  /** The id of the connection the mockup is drawn over, when one is chosen. */
  connection?: string;
  /** The DMS assistant takes the request, rather than the developer's own agent. */
  hasAssistant: boolean;
}>();
const emit = defineEmits<{
  remove: [file: File];
  "add-files": [];
  "pick-database": [];
}>();

const { t } = useI18n();
const PREFIX = "dms.mockup.new_received";
const SHEET_EXTENSIONS: readonly string[] = ["csv", "xls", "xlsx"];
const NEXT_STEPS = [1, 2, 3] as const;
/** The circumference of the ring's circle, whose radius is 15 in a 36 unit box. */
const RING_LENGTH = 2 * Math.PI * 15;

const imageUrls = shallowReactive(new Map<File, string>());
const csvNotes = shallowReactive(new Map<File, string>());

const form = computed(() => ({
  title: props.title,
  description: props.description,
  files: props.files,
  database: props.database,
}));
const readiness = computed(() => receivedReadiness(form.value));
const databaseStatus = computed(
  () =>
    receivedChecks(form.value).find((check) => check.part === "database")
      ?.status,
);
const drawer = computed(() => (props.hasAssistant ? "assistant" : "own_agent"));
/** What to add next; a database already chosen says what holds it back instead. */
const nextText = computed(() => {
  const { next } = readiness.value;
  const status = databaseStatus.value;
  if (next === "database" && status !== undefined && status !== "none") {
    return t(`${PREFIX}.empty_database_${status}`);
  }
  return t(`${PREFIX}.next_${next ?? "done"}`);
});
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

const REMOVE_SELECTOR = "[data-dms-mockup-new-file-remove]";

/** Removes `file`, then keeps the focus in its block: on the remove button now in its place, else on Add. */
async function remove(file: File, event: Event): Promise<void> {
  const { currentTarget } = event;
  const block =
    currentTarget instanceof HTMLElement
      ? currentTarget.closest("section")
      : null;
  if (!block || !(currentTarget instanceof HTMLElement)) {
    emit("remove", file);
    return;
  }
  const at = [...block.querySelectorAll(REMOVE_SELECTOR)].indexOf(
    currentTarget,
  );
  emit("remove", file);
  await nextTick();
  const left = block.querySelectorAll<HTMLElement>(REMOVE_SELECTOR);
  const next =
    left[Math.min(at, left.length - 1)] ?? block.querySelector("button");
  next?.focus();
}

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
    <div
      class="border-default bg-default border-thin flex items-center gap-4 rounded-md p-4"
      :data-dms-mockup-new-summary-level="readiness.level"
    >
      <div
        class="relative grid size-14 shrink-0 place-items-center"
        role="img"
        :aria-label="
          t(`${PREFIX}.ring`, {
            ready: String(readiness.ready),
            total: String(readiness.parts.length),
          })
        "
        data-dms-mockup-new-summary-ring
      >
        <svg viewBox="0 0 36 36" class="absolute inset-0 size-full -rotate-90">
          <circle
            cx="18"
            cy="18"
            r="15"
            fill="none"
            stroke-width="3.5"
            class="stroke-(--ui-border-accented)"
          />
          <circle
            v-if="readiness.ready"
            cx="18"
            cy="18"
            r="15"
            fill="none"
            stroke-width="3.5"
            stroke-linecap="round"
            class="stroke-(--ui-primary)"
            :stroke-dasharray="`${(readiness.ready / readiness.parts.length) * RING_LENGTH} ${RING_LENGTH}`"
          />
        </svg>
        <span
          class="text-highlighted relative text-sm font-semibold tabular-nums"
          aria-hidden="true"
        >
          {{ readiness.ready }}/{{ readiness.parts.length }}
        </span>
      </div>
      <div class="min-w-0">
        <p class="text-highlighted text-sm font-semibold">
          {{ t(`${PREFIX}.level_${readiness.level}`) }}
        </p>
        <p class="text-muted mt-0.5 text-xs" data-dms-mockup-new-summary-next>
          {{ nextText }}
        </p>
      </div>
    </div>
    <ul class="grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
      <li
        v-for="item in readiness.parts"
        :key="item.part"
        class="flex min-w-0 items-center gap-2"
        :class="item.isReady ? 'text-default' : 'text-muted'"
        :data-dms-mockup-new-summary-part="item.part"
        :data-dms-mockup-new-summary-ready="item.isReady"
      >
        <UIcon
          :name="
            item.isReady ? 'i-lucide-circle-check' : 'i-lucide-circle-dashed'
          "
          class="size-4 shrink-0"
          :class="item.isReady ? 'text-success' : 'text-dimmed'"
        />
        <span class="truncate">
          {{
            item.count
              ? t(`${PREFIX}.counted`, {
                  part: t(`${PREFIX}.part_${item.part}`),
                  count: String(item.count),
                })
              : t(`${PREFIX}.part_${item.part}`)
          }}
        </span>
      </li>
    </ul>

    <section
      class="border-default border-t-thin pt-4"
      data-dms-mockup-new-summary-images
    >
      <div class="mb-2 flex items-center justify-between gap-2">
        <h3 class="text-highlighted text-sm font-semibold">
          {{ t(`${PREFIX}.images`) }}
        </h3>
        <UButton
          type="button"
          size="xs"
          color="primary"
          variant="link"
          :aria-label="t(`${PREFIX}.add_images`)"
          data-dms-mockup-new-summary-add-images
          @click="emit('add-files')"
        >
          {{ t(`${PREFIX}.add`) }}
        </UButton>
      </div>
      <ul v-if="images.length" class="grid grid-cols-2 gap-2 sm:grid-cols-3">
        <li
          v-for="(file, index) in images"
          :key="`${index}:${file.name}`"
          class="border-default bg-default border-thin relative overflow-hidden rounded-md"
          data-dms-mockup-new-summary-image
        >
          <img
            :src="imageUrls.get(file)"
            alt=""
            class="h-20 w-full object-cover object-top"
          />
          <UButton
            type="button"
            size="xs"
            color="neutral"
            variant="outline"
            icon="i-lucide-x"
            class="absolute top-1 right-1"
            :aria-label="t('dms.mockup.new_files_remove', { name: file.name })"
            data-dms-mockup-new-file-remove
            @click="remove(file, $event)"
          />
          <p class="flex justify-between gap-2 px-2 py-1 text-xs">
            <span class="text-default truncate">{{ file.name }}</span>
            <span class="text-muted shrink-0 tabular-nums">
              {{ formatReferenceSize(file.size) }}
            </span>
          </p>
        </li>
      </ul>
      <p
        v-else
        class="border-accented text-muted border-thin flex items-center gap-3 rounded-md border-dashed p-3 text-xs"
        data-dms-mockup-new-summary-empty
      >
        <UIcon name="i-lucide-image" class="text-dimmed size-5 shrink-0" />
        {{ t(`${PREFIX}.empty_images`) }}
      </p>
    </section>

    <section
      class="border-default border-t-thin pt-4"
      data-dms-mockup-new-summary-documents
    >
      <div class="mb-2 flex items-center justify-between gap-2">
        <h3 class="text-highlighted text-sm font-semibold">
          {{ t(`${PREFIX}.documents`) }}
        </h3>
        <UButton
          type="button"
          size="xs"
          color="primary"
          variant="link"
          :aria-label="t(`${PREFIX}.add_documents`)"
          data-dms-mockup-new-summary-add-documents
          @click="emit('add-files')"
        >
          {{ t(`${PREFIX}.add`) }}
        </UButton>
      </div>
      <ul v-if="documents.length" class="space-y-2">
        <li
          v-for="(file, index) in documents"
          :key="`${index}:${file.name}`"
          class="border-default bg-default border-thin flex items-center gap-3 rounded-md px-3 py-2 text-sm"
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
          <UButton
            type="button"
            size="xs"
            color="neutral"
            variant="ghost"
            icon="i-lucide-x"
            :aria-label="t('dms.mockup.new_files_remove', { name: file.name })"
            data-dms-mockup-new-file-remove
            @click="remove(file, $event)"
          />
        </li>
      </ul>
      <p
        v-else
        class="border-accented text-muted border-thin flex items-center gap-3 rounded-md border-dashed p-3 text-xs"
        data-dms-mockup-new-summary-empty
      >
        <UIcon name="i-lucide-file-text" class="text-dimmed size-5 shrink-0" />
        {{ t(`${PREFIX}.empty_documents`) }}
      </p>
    </section>

    <section
      class="border-default border-t-thin pt-4"
      data-dms-mockup-new-summary-tables
    >
      <div class="mb-2 flex items-center justify-between gap-2">
        <h3 class="text-highlighted min-w-0 truncate text-sm font-semibold">
          {{
            connection
              ? t(`${PREFIX}.database_named`, { connection })
              : t(`${PREFIX}.database`)
          }}
        </h3>
        <UButton
          type="button"
          size="xs"
          color="primary"
          variant="link"
          :aria-label="
            connection
              ? t(`${PREFIX}.change_database`)
              : t(`${PREFIX}.choose_database`)
          "
          data-dms-mockup-new-summary-pick-database
          @click="emit('pick-database')"
        >
          {{ connection ? t(`${PREFIX}.change`) : t(`${PREFIX}.choose`) }}
        </UButton>
      </div>
      <ul v-if="tables.length" class="grid grid-cols-2 gap-2 sm:grid-cols-3">
        <li
          v-for="table in tables"
          :key="table.relation"
          class="border-default bg-default border-thin min-w-0 rounded-md px-3 py-2 text-xs"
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
      <p
        v-else
        class="border-accented text-muted border-thin flex items-center gap-3 rounded-md border-dashed p-3 text-xs"
        :data-dms-mockup-new-summary-database="databaseStatus"
        data-dms-mockup-new-summary-empty
      >
        <UIcon name="i-lucide-database" class="text-dimmed size-5 shrink-0" />
        {{ t(`${PREFIX}.empty_database_${databaseStatus}`) }}
      </p>
    </section>

    <section class="border-default border-t-thin pt-4">
      <h3 class="text-highlighted mb-2 text-sm font-semibold">
        {{ t(`${PREFIX}.next_steps`) }}
      </h3>
      <ol
        class="text-muted space-y-1.5 text-xs"
        data-dms-mockup-new-summary-steps
      >
        <li v-for="step in NEXT_STEPS" :key="step" class="flex gap-2">
          <span class="text-highlighted font-semibold tabular-nums">
            {{ step }}
          </span>
          {{ t(`${PREFIX}.steps_${drawer}_${step}`) }}
        </li>
      </ol>
    </section>
  </aside>
</template>
