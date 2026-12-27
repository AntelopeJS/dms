<script setup lang="ts">
import { computed, ref, useId } from "vue";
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
 * the file picker, and the list of what is attached, each with a
 * button to remove it. A file the create API would refuse (its extension, its
 * size, the number of files) is not added, and the reason is read
 * out next to the list.
 */
const files = defineModel<File[]>("files", { required: true });

const BYTES_PER_MIB = 1024 * 1024;

const { t } = useI18n();
const labelId = useId();
const hintId = useId();
const problems = ref<ReferenceProblem[]>([]);

const limits = {
  count: String(MAX_REFERENCE_FILES),
  size: String(MAX_REFERENCE_BYTES / BYTES_PER_MIB),
};

function problemText({ kind, name }: ReferenceProblem): string {
  return t(`dms.mockup.new_files_${kind}`, { name, ...limits });
}

const problemTexts = computed(() => problems.value.map(problemText));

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

function remove(index: number): void {
  files.value = files.value.filter((_, at) => at !== index);
  problems.value = [];
}
</script>

<template>
  <div class="space-y-2" data-dms-mockup-new-files>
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
        data-dms-mockup-new-files-choose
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
    <ul
      v-if="files.length"
      :aria-label="t('dms.mockup.new_files_list')"
      class="divide-default border-default divide-y-thin border-thin rounded-md"
      data-dms-mockup-new-files-list
    >
      <li
        v-for="(file, index) in files"
        :key="`${index}:${file.name}`"
        class="flex items-center gap-2 px-3 py-1.5 text-sm"
        data-dms-mockup-new-file
      >
        <span class="text-default min-w-0 flex-1 truncate">
          {{ file.name }}
        </span>
        <span class="text-muted text-xs tabular-nums">
          {{ formatReferenceSize(file.size) }}
        </span>
        <UButton
          type="button"
          size="xs"
          color="neutral"
          variant="ghost"
          icon="i-lucide-x"
          :aria-label="t('dms.mockup.new_files_remove', { name: file.name })"
          data-dms-mockup-new-file-remove
          @click="remove(index)"
        />
      </li>
    </ul>
  </div>
</template>
