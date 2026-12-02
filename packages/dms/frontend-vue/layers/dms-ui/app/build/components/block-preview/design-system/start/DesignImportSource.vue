<script setup lang="ts">
import { computed, ref } from "vue";
import type { SourceFile } from "../../../../composables/block-preview/useDesignStart";
import type { ImportFormat } from "../../../../utils/designImport";

/**
 * The source of an import: files picked, or text pasted. Figma exports a
 * file per mode, so a Figma import takes several files; a Tailwind theme
 * and a Tokens Studio export are one file each.
 */
const props = defineProps<{
  format: ImportFormat;
  /** The files read now, named in the picker. */
  files: readonly SourceFile[];
  isReading: boolean;
}>();
const emit = defineEmits<{ source: [files: SourceFile[]] }>();
const { t } = useI18n();
const K = "dms.mockup.design_system";

const ACCEPT = new Map<ImportFormat, string>([
  ["tailwind", ".css,text/css"],
  ["figma", ".json,application/json"],
  ["tokens-studio", ".json,application/json"],
]);
const pasted = ref("");
const input = ref<HTMLInputElement>();
const isMultiple = computed(() => props.format === "figma");
const picked = computed(() =>
  props.files.length === 1
    ? (props.files[0]?.name ?? "")
    : t(`${K}.import_files_count`, { count: String(props.files.length) }),
);

async function pick(event: Event): Promise<void> {
  const target = event.target;
  if (!(target instanceof HTMLInputElement) || !target.files) return;
  const files = await Promise.all(
    [...target.files].map(async (file) => ({
      name: file.webkitRelativePath || file.name,
      text: await file.text(),
    })),
  );
  target.value = "";
  if (files.length > 0) emit("source", files);
}

function readPasted(): void {
  const text = pasted.value.trim();
  if (!text) return;
  const name = props.format === "tailwind" ? "pasted.css" : "pasted.json";
  emit("source", [{ name, text }]);
}
</script>

<template>
  <div class="flex flex-col gap-2" data-dms-design-import-source>
    <div class="flex items-center gap-2">
      <UButton
        size="sm"
        color="neutral"
        variant="outline"
        icon="i-ph-upload-simple"
        :label="
          t(isMultiple ? `${K}.import_pick_files` : `${K}.import_pick_file`)
        "
        :loading="isReading"
        data-dms-design-import-pick
        @click="input?.click()"
      />
      <span v-if="files.length > 0" class="text-muted min-w-0 truncate text-xs">
        {{ picked }}
      </span>
      <input
        ref="input"
        type="file"
        class="hidden"
        :accept="ACCEPT.get(format)"
        :multiple="isMultiple"
        data-dms-design-import-file
        @change="pick"
      />
    </div>
    <UTextarea
      v-model="pasted"
      :rows="files.length > 0 ? 2 : 6"
      class="w-full font-mono text-xs"
      :placeholder="t(`${K}.import_paste_${format.replace('-', '_')}`)"
      data-dms-design-import-paste
    />
    <UButton
      size="sm"
      color="neutral"
      class="self-start"
      :disabled="!pasted.trim() || isReading"
      :label="t(`${K}.import_read`)"
      data-dms-design-import-read
      @click="readPasted"
    />
  </div>
</template>
