<script setup lang="ts">
import type { DesignSystems } from "../../../composables/block-preview/useDesignSystems";

/**
 * The project's design systems as rows to pick from: each shows its name,
 * its version and a ★ Platform badge on the one the dashboard draws, and a
 * check marks the one this mockup uses. Picking a row switches this mockup
 * alone, at once; the other mockups and the dashboard keep theirs.
 */
const props = defineProps<{ systems: DesignSystems }>();
const { t } = useI18n();
const K = "dms.mockup.design_system";

const { systems, current, canSelect, isBusy } = props.systems;

function pick(name: string): void {
  if (name !== current.value?.name) void props.systems.select(name);
}
</script>

<template>
  <div
    class="flex flex-col gap-0.5"
    role="radiogroup"
    :aria-label="t(`${K}.chip_title`)"
    data-dms-design-systems
  >
    <DmsRowButton
      v-for="system in systems"
      :key="system.name"
      class="gap-2 rounded-md px-2 py-1.5"
      role="radio"
      :aria-checked="system.name === current?.name"
      :disabled="!canSelect || isBusy"
      :data-dms-design-system-row="system.name"
      @click="pick(system.name)"
    >
      <span class="size-4 shrink-0">
        <UIcon
          v-if="system.name === current?.name"
          name="i-ph-check"
          class="text-primary size-4"
          data-dms-design-system-check
        />
      </span>
      <span
        class="text-highlighted min-w-0 flex-1 truncate text-sm font-medium"
      >
        {{ system.name }}
      </span>
      <span class="text-muted font-label text-xs">v{{ system.seq }}</span>
      <UBadge
        v-if="system.platform"
        size="sm"
        color="neutral"
        variant="soft"
        data-dms-design-system-platform
      >
        ★ {{ t(`${K}.platform`) }}
      </UBadge>
    </DmsRowButton>
  </div>
</template>
