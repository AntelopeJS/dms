<script setup lang="ts">
import { computed } from "vue";
import type { DesignRole } from "../../../utils/designSystem";
import type { DesignPalette } from "../../../utils/designSystemView";

/** A colour role in the Simple inspector: its palette, and, opened, every palette to point it at, the project's first. */
const props = defineProps<{
  role: DesignRole;
  palette: string | undefined;
  palettes: readonly DesignPalette[];
  disabled: boolean;
}>();
const isOpen = defineModel<boolean>("open", { required: true });
const emit = defineEmits<{ pick: [palette: string] }>();
const { t } = useI18n();

const current = computed(() =>
  props.palettes.find((palette) => palette.name === props.palette),
);
const groups = computed(() =>
  [true, false]
    .map((isProject) => ({
      isProject,
      palettes: props.palettes.filter(
        (palette) => palette.isProject === isProject,
      ),
    }))
    .filter((group) => group.palettes.length > 0),
);
const panelId = computed(() => `dms-design-role-${props.role}`);
</script>

<template>
  <div
    class="rounded-md transition-colors"
    :class="{ 'bg-elevated/60': isOpen }"
    :data-dms-design-role-row="role"
  >
    <button
      type="button"
      class="hover:bg-elevated focus-visible:ring-primary flex w-full items-center gap-2.5 rounded-md px-2 py-1.5 text-start outline-none focus-visible:ring-2"
      :aria-expanded="isOpen"
      :aria-controls="panelId"
      @click="isOpen = !isOpen"
    >
      <span
        class="ring-default size-5 shrink-0 rounded-full ring-1"
        :style="{ background: current?.steps['500'] }"
      />
      <span class="text-default flex-1 text-sm">
        {{ t(`dms.mockup.design_system.role_${role}`) }}
      </span>
      <span class="text-muted text-xs">{{ palette }}</span>
      <UIcon
        name="i-ph-caret-down"
        class="text-dimmed size-3.5 transition-transform"
        :class="{ 'rotate-180': isOpen }"
      />
    </button>
    <div
      v-if="isOpen"
      :id="panelId"
      class="flex flex-col gap-2 px-2 pt-1 pb-2.5"
    >
      <div v-for="group in groups" :key="String(group.isProject)">
        <p class="text-dimmed mb-1 text-[11px] font-medium">
          {{
            t(
              `dms.mockup.design_system.palettes_${group.isProject ? "project" : "all"}`,
            )
          }}
        </p>
        <div class="grid grid-cols-9 gap-1">
          <button
            v-for="choice in group.palettes"
            :key="choice.name"
            type="button"
            class="focus-visible:ring-primary relative aspect-square rounded-full outline-none hover:scale-110 focus-visible:ring-2 motion-safe:transition-transform"
            :class="
              choice.name === palette
                ? 'ring-highlighted ring-2 ring-offset-1 ring-offset-(--ui-bg)'
                : 'ring-default ring-1'
            "
            :style="{ background: choice.steps['500'] }"
            :title="choice.name"
            :aria-label="choice.name"
            :aria-pressed="choice.name === palette"
            :disabled="disabled"
            :data-dms-design-palette="choice.name"
            @click="emit('pick', choice.name)"
          />
        </div>
      </div>
    </div>
  </div>
</template>
