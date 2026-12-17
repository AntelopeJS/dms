<script setup lang="ts">
import { computed, onMounted } from "vue";
import type { DesignSystem } from "../../../composables/block-preview/useDesignSystem";
import type { DesignSystems } from "../../../composables/block-preview/useDesignSystems";

/**
 * The design system this mockup uses, at the top of the Design system
 * panel, as a select over the project's systems: its trigger draws the
 * system's colour, name and version, and ★ when the dashboard draws it, and
 * each row names, versions and stars a system as the toolbar chip's rows do.
 * The list is read when the panel opens. Picking one switches this mockup
 * alone, at once.
 */
const props = defineProps<{ design: DesignSystem; systems: DesignSystems }>();
const { t } = useI18n();
const K = "dms.mockup.design_system";

const { shown } = props.design;
const { systems, current, canSelect, isBusy } = props.systems;

const items = computed(() =>
  systems.value.map((system) => ({
    value: system.name,
    label: system.name,
    seq: system.seq,
    platform: system.platform,
  })),
);
onMounted(() => void props.systems.load());

const model = computed({
  get: () => current.value?.name,
  set: (name: string | undefined) => {
    if (name !== undefined && name !== current.value?.name) {
      void props.systems.select(name);
    }
  },
});
</script>

<template>
  <USelect
    v-model="model"
    :items="items"
    size="sm"
    class="min-w-0 flex-1"
    :disabled="!canSelect || isBusy"
    :aria-label="t(`${K}.chip_title`)"
    :content="{ 'data-dms-chrome': '' }"
    data-dms-design-system-select
  >
    <template v-if="current" #default>
      <span class="flex min-w-0 items-center gap-2">
        <span
          class="ring-default rounded-pill size-3 shrink-0 ring-1"
          aria-hidden="true"
          :style="{ background: shown?.light['--ui-color-primary-500'] }"
          data-dms-design-system-swatch
        />
        <span class="text-highlighted min-w-0 truncate text-sm font-medium">
          {{ current.name }}
        </span>
        <span
          class="text-muted font-label shrink-0 text-xs"
          data-dms-design-system-version
        >
          v{{ current.seq }}
        </span>
        <span
          v-if="current.platform"
          class="text-muted shrink-0 text-xs"
          :title="t(`${K}.platform`)"
          data-dms-design-system-platform
        >
          ★
          <span class="sr-only">{{ t(`${K}.platform`) }}</span>
        </span>
      </span>
    </template>
    <template #item-label="{ item }">
      <span class="flex min-w-0 items-center gap-2">
        <span class="min-w-0 truncate">{{ item.label }}</span>
        <span class="text-muted font-label shrink-0 text-xs">
          v{{ item.seq }}
        </span>
        <span v-if="item.platform" class="text-muted shrink-0 text-xs">★</span>
      </span>
    </template>
  </USelect>
</template>
