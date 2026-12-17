<script setup lang="ts">
import { type ImportRow, rowValue } from "../../../../utils/designImport";

defineProps<{
  row: ImportRow;
  choice: string;
  items: { value: string; label: string }[];
  confidence: "high" | "medium" | "low" | "yours";
  disabled: boolean;
}>();
const emit = defineEmits<{ place: [choice: string] }>();
const { t } = useI18n();
const K = "dms.mockup.design_system";

const CONFIDENCE_COLOR = {
  high: "success",
  medium: "warning",
  low: "error",
  yours: "neutral",
} as const;
</script>

<template>
  <tr class="border-default border-b-thin" :data-dms-design-import-row="row.id">
    <td
      class="text-default font-label w-[34%] truncate py-1.5 pe-2"
      :title="row.id"
    >
      {{ row.id }}
    </td>
    <td class="w-[22%] py-1.5 pe-2">
      <span class="flex min-w-0 items-center gap-1">
        <template v-if="row.type === 'color'">
          <span
            v-for="scheme in ['light', 'dark'] as const"
            :key="scheme"
            class="ring-default size-3.5 shrink-0 rounded ring-1"
            :style="{ background: rowValue(row, scheme) ?? 'transparent' }"
            :title="`${scheme} ${rowValue(row, scheme) ?? '—'}`"
          />
        </template>
        <span class="text-muted font-label truncate">
          {{ rowValue(row, "light") ?? rowValue(row, "dark") }}
        </span>
      </span>
    </td>
    <td class="py-1 pe-2">
      <USelect
        :model-value="choice"
        :items="items"
        size="xs"
        class="w-full"
        :disabled="disabled"
        :aria-label="t(`${K}.import_col_target_of`, { source: row.id })"
        data-dms-design-import-choice
        @update:model-value="emit('place', String($event))"
      />
    </td>
    <td class="w-20 py-1.5">
      <UBadge
        size="sm"
        variant="soft"
        :color="CONFIDENCE_COLOR[confidence]"
        :label="t(`${K}.import_confidence_${confidence}`)"
        data-dms-design-import-confidence
      />
    </td>
  </tr>
</template>
