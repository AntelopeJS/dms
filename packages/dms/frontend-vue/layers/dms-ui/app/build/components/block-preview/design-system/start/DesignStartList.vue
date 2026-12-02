<script setup lang="ts">
import {
  DESIGN_STARTS,
  type DesignStart,
  startId,
} from "../../../../utils/designImport";

defineProps<{ disabled?: boolean }>();
/**
 * Where the project's design system can start from: the DMS default, a
 * blank start, or another tool's theme. Picking one opens the start screen,
 * which writes nothing before Apply.
 */
const emit = defineEmits<{ pick: [start: DesignStart] }>();
const { t } = useI18n();
const K = "dms.mockup.design_system";

const ICONS = new Map([
  ["dms-default", "i-ph-arrow-counter-clockwise"],
  ["blank", "i-ph-circle-half"],
  ["import-tailwind", "i-ph-file-css"],
  ["import-figma", "i-ph-figma-logo"],
  ["import-tokens-studio", "i-ph-brackets-curly"],
]);
const STARTS = DESIGN_STARTS.map((start) => ({
  start,
  id: startId(start),
  key: startId(start).replace(/-/g, "_"),
}));
</script>

<template>
  <ul class="flex flex-col gap-0.5" data-dms-design-starts>
    <li v-for="{ start, id, key } in STARTS" :key="id">
      <button
        type="button"
        class="hover:bg-elevated focus-visible:ring-primary flex w-full items-center gap-3 rounded-md px-2 py-1.5 text-start outline-none focus-visible:ring-2 disabled:opacity-50"
        :disabled="disabled"
        :data-dms-design-start="id"
        @click="emit('pick', start)"
      >
        <UIcon
          :name="ICONS.get(id) ?? 'i-ph-palette'"
          class="text-muted size-4 shrink-0"
        />
        <span class="min-w-0 flex-1">
          <span class="text-highlighted block text-sm font-medium">
            {{ t(`${K}.start_${key}`) }}
          </span>
          <span class="text-muted block truncate text-xs">
            {{ t(`${K}.start_${key}_hint`) }}
          </span>
        </span>
      </button>
    </li>
  </ul>
</template>
