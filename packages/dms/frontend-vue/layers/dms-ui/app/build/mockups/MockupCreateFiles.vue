<script setup lang="ts">
import { computed, ref, useId, useTemplateRef } from "vue";
import {
  addReferences,
  formatReferenceSize,
  MAX_REFERENCE_BYTES,
  MAX_REFERENCE_FILES,
  MAX_REFERENCES_BYTES,
  REFERENCE_ACCEPT,
  type ReferenceProblem,
} from "./references";

/**
 * The files and images a new mockup is drawn from: a button that opens the
 * file picker, a drop zone, and the list of what is attached, each with a
 * button to remove it. A file the create API would refuse (its extension, its
 * size, the number of files, the total) is not added, and the reason is read
 * out next to the list.
 */
const files = defineModel<File[]>("files", { required: true });

const BYTES_PER_MIB = 1024 * 1024;

const { t } = useI18n();
const labelId = useId();
const hintId = useId();
const input = useTemplateRef<HTMLInputElement>("input");
const isOver = ref(false);
const problems = ref<ReferenceProblem[]>([]);

const limits = {
  count: String(MAX_REFERENCE_FILES),
  size: String(MAX_REFERENCE_BYTES / BYTES_PER_MIB),
  total: String(MAX_REFERENCES_BYTES / BYTES_PER_MIB),
};

function problemText({ kind, name }: ReferenceProblem): string {
  return t(`dms.mockup.new_files_${kind}`, { name, ...limits });
}

const problemTexts = computed(() => problems.value.map(problemText));

function add(list: FileList | null | undefined): void {
  if (!list) return;
  const checked = addReferences(files.value, [...list]);
  files.value = checked.files;
  problems.value = checked.problems;
}

function pick(event: Event): void {
  const { target } = event;
  if (!(target instanceof HTMLInputElement)) return;
  add(target.files);
  target.value = "";
}

function drop(event: DragEvent): void {
  isOver.value = false;
  add(event.dataTransfer?.files);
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
    <div
      role="group"
      :aria-labelledby="labelId"
      :aria-describedby="hintId"
      class="border-accented flex flex-col items-center gap-2 rounded-[var(--dms-radius-card)] border border-dashed p-4 text-center transition-colors"
      :class="isOver && 'border-primary bg-elevated'"
      data-dms-mockup-new-dropzone
      @dragenter.prevent="isOver = true"
      @dragover.prevent="isOver = true"
      @dragleave="isOver = false"
      @drop.prevent="drop"
    >
      <UButton
        type="button"
        color="neutral"
        variant="outline"
        icon="i-lucide-paperclip"
        data-dms-mockup-new-files-choose
        @click="input?.click()"
      >
        {{ t("dms.mockup.new_files_choose") }}
      </UButton>
      <p :id="hintId" class="text-muted text-xs">
        {{ t("dms.mockup.new_files_hint", limits) }}
      </p>
      <input
        ref="input"
        type="file"
        multiple
        hidden
        :accept="REFERENCE_ACCEPT"
        data-dms-mockup-new-file-input
        @change="pick"
      />
    </div>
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
      class="divide-default border-default divide-y rounded-md border"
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
