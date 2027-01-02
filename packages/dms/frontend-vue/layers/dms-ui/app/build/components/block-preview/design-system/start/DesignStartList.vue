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
  ["preset-glass", "i-ph-drop"],
  ["preset-pastel", "i-ph-flower"],
  ["preset-terminal", "i-ph-terminal-window"],
  ["preset-aurora", "i-ph-moon-stars"],
  ["import-tailwind", "i-ph-file-css"],
  ["import-figma", "i-ph-figma-logo"],
  ["import-tokens-studio", "i-ph-brackets-curly"],
]);
const ROWS = [
  { id: "logo", key: "logo", icon: "i-ph-image", start: undefined },
  ...DESIGN_STARTS.map((start) => {
    const id = startId(start);
    return {
      id,
      key: id.replace(/-/g, "_"),
      icon: ICONS.get(id) ?? "i-ph-palette",
      start,
    };
  }),
];
</script>

<template>
  <ul class="flex flex-col gap-0.5" data-dms-design-starts>
    <li v-for="row in ROWS" :key="row.id">
      <DmsRowButton
        class="rounded-md px-2 py-1.5"
        :disabled="disabled"
        :data-dms-design-from-logo="row.start ? undefined : ''"
        :data-dms-design-start="row.start ? row.id : undefined"
        @click="row.start ? emit('pick', row.start) : emit('logo')"
      >
        <UIcon :name="row.icon" class="text-muted size-4 shrink-0" />
        <span class="min-w-0 flex-1">
          <span class="text-highlighted block text-sm font-medium">
            {{ t(`${K}.start_${row.key}`) }}
          </span>
          <span
            class="text-muted block text-xs"
            :class="{ truncate: Boolean(row.start) }"
          >
            {{ t(`${K}.start_${row.key}_hint`) }}
          </span>
        </span>
      </DmsRowButton>
    </li>
  </ul>
</template>
