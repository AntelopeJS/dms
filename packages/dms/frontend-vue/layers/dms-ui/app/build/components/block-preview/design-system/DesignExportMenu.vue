<script setup lang="ts">
import { computed } from "vue";
import { downloadFile } from "#dms-core/app/utils/downloadFile";
import type { DesignSystem } from "../../../composables/block-preview/useDesignSystem";
import { detach } from "../../../composables/detach";
import {
  DESIGN_EXPORT_FORMATS,
  type DesignExportFormat,
  exportFile,
} from "../../../utils/designSystem";
import { brandName } from "../../../utils/designSystemView";

/**
 * Export of what `design/` holds (D42): one DTCG document another tool
 * reads, offered once `design/` exists, or the `DESIGN.md` an agent reads,
 * each saved as a file.
 */
const props = defineProps<{ design: DesignSystem }>();
const { t } = useI18n();
const K = "dms.mockup.design_system";

async function save(format: DesignExportFormat): Promise<void> {
  const files = await props.design.exported();
  if (!files) return;
  const brand = brandName(props.design.snapshot.value?.document);
  const file = exportFile(files, format, brand);
  if (!file) return;
  const url = URL.createObjectURL(new Blob([file.text], { type: file.type }));
  try {
    downloadFile(url, file.name);
  } finally {
    URL.revokeObjectURL(url);
  }
}

const items = computed(() =>
  DESIGN_EXPORT_FORMATS.map((format) => ({
    label: t(`${K}.export_${format}`),
    icon: format === "dtcg" ? "i-ph-brackets-curly" : "i-ph-file-text",
    disabled: format === "dtcg" && !props.design.snapshot.value?.exists,
    onSelect: () => detach(save(format)),
  })),
);
</script>

<template>
  <UDropdownMenu :items="items" :content="{ align: 'end', side: 'top' }">
    <UButton
      size="xs"
      color="neutral"
      variant="outline"
      class="rounded-md"
      icon="i-ph-download-simple"
      :label="t(`${K}.export`)"
      data-dms-design-export
    />
  </UDropdownMenu>
</template>
