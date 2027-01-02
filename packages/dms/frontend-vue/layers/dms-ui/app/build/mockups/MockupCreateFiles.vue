<script setup lang="ts">
import { computed, ref, useId, watch } from "vue";
import {
  addReferences,
  formatReferenceSize,
  MAX_REFERENCE_BYTES,
  MAX_REFERENCE_FILES,
  REFERENCE_ACCEPT,
  type ReferenceProblem,
} from "./references";

/**
 * The files and images a new mockup is drawn from: a drop zone that opens
 * the file picker, and how many files are attached and their total size. The
 * page's "What the AI will receive" column lists them, each with its remove
 * button. A file the create API would refuse (its extension, its size, the
 * number of files) is not added, and the reason is read out under the zone,
 * until a file is removed. `open` opens the file picker.
 */
const files = defineModel<File[]>("files", { required: true });

const BYTES_PER_MIB = 1024 * 1024;

const { t } = useI18n();
const labelId = useId();
const hintId = useId();
const problems = ref<ReferenceProblem[]>([]);
const root = ref<HTMLElement>();

const limits = {
  count: String(MAX_REFERENCE_FILES),
  size: String(MAX_REFERENCE_BYTES / BYTES_PER_MIB),
};

function problemText({ kind, name }: ReferenceProblem): string {
  return t(`dms.mockup.new_files_${kind}`, { name, ...limits });
}

const problemTexts = computed(() => problems.value.map(problemText));
const attached = computed(() => {
  const count = files.value.length;
  const bytes = files.value.reduce((sum, file) => sum + file.size, 0);
  return t(
    "dms.mockup.new_files_attached",
    { count, size: formatReferenceSize(bytes) },
    count,
  );
});

function add(list: readonly File[]): void {
  const checked = addReferences(files.value, list);
  files.value = checked.files;
  problems.value = checked.problems;
}

/** Says why the files a drop left out were not added, beside what the same drop refused. */
function refuse(list: readonly File[], added: readonly File[]): void {
  const ofAdded = added.length > 0 ? problems.value : [];
  problems.value = [...ofAdded, ...addReferences(files.value, list).problems];
}

watch(
  () => files.value.length,
  (count, previous) => {
    if (count < previous) problems.value = [];
  },
);

defineExpose({
  /** Opens the file picker. */
  open: () =>
    root.value?.querySelector<HTMLInputElement>('input[type="file"]')?.click(),
});
</script>

<template>
  <div ref="root" class="space-y-2" data-dms-mockup-new-files>
    <span :id="labelId" class="text-highlighted block text-sm font-medium">
      {{ t("dms.mockup.new_files_label") }}
    </span>
    <DmsDropZone
      multiple
      :accept="REFERENCE_ACCEPT"
      :aria-labelledby="labelId"
      :aria-describedby="hintId"
      class="flex-col gap-2 p-4 text-center"
      data-dms-mockup-new-dropzone
      @select="add"
      @refuse="refuse"
    >
      <span
        class="text-default inline-flex items-center gap-1.5 text-sm font-medium"
      >
        <UIcon name="i-lucide-paperclip" class="size-4" />
        {{ t("dms.mockup.new_files_choose") }}
      </span>
      <span :id="hintId" class="text-muted text-xs">
        {{ t("dms.mockup.new_files_hint", limits) }}
      </span>
    </DmsDropZone>
    <p
      v-if="problemTexts.length"
      role="alert"
      class="text-error text-xs"
      data-dms-mockup-new-files-problems
    >
      <span v-for="text in problemTexts" :key="text" class="block">
        {{ text }}
      </span>
    </p>
    <p
      v-if="files.length"
      class="text-muted text-xs tabular-nums"
      data-dms-mockup-new-files-attached
    >
      {{ attached }}
    </p>
  </div>
</template>
