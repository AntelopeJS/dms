<script setup lang="ts">
import {
  DESIGN_STARTS,
  type DesignStart,
  startId,
} from "../../../../utils/designImport";

defineProps<{ disabled?: boolean }>();
/**
 * Where the project's design system can start from: first a logo, which asks
 * the AI for a design system (`logo`), then the DMS default, the presets the
 * DMS ships, or another tool's theme. Picking one of those opens the start
 * screen, which writes nothing before Apply.
 */
const emit = defineEmits<{ logo: []; pick: [start: DesignStart] }>();
const { t } = useI18n();
const K = "dms.mockup.design_system";

const ICONS = new Map([
  ["dms-default", "i-ph-arrow-counter-clockwise"],
  ["preset-clean", "i-ph-sparkle"],
  ["preset-editorial", "i-ph-newspaper"],
  ["preset-brutalist", "i-ph-square"],
  ["preset-pastel", "i-ph-flower"],
  ["preset-terminal", "i-ph-terminal-window"],
  ["preset-glass", "i-ph-drop"],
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
    <li>
      <DmsRowButton
        class="rounded-md px-2 py-1.5"
        :disabled="disabled"
        data-dms-design-from-logo
        @click="emit('logo')"
      >
        <UIcon name="i-ph-image" class="text-muted size-4 shrink-0" />
        <span class="min-w-0 flex-1">
          <span class="text-highlighted block text-sm font-medium">
            {{ t(`${K}.start_logo`) }}
          </span>
          <span class="text-muted block text-xs">
            {{ t(`${K}.start_logo_hint`) }}
          </span>
        </span>
      </DmsRowButton>
    </li>
    <li v-for="{ start, id, key } in STARTS" :key="id">
      <DmsRowButton
        class="rounded-md px-2 py-1.5"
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
      </DmsRowButton>
    </li>
  </ul>
</template>
