<script setup lang="ts">
import { computed, ref, watch } from "vue";
import type { DesignRole, PaletteStep } from "../../../utils/designSystem";
import type { DesignPalette } from "../../../utils/designSystemView";
import DesignColorField from "./DesignColorField.vue";
import DesignShadeRamp from "./DesignShadeRamp.vue";

/**
 * A colour role in the Simple inspector: its colour, typed or picked, which
 * makes the role's own palette at once, its palette, and, opened, its
 * eleven shades to edit one by one and every palette to point it at, the
 * project's first. The `choices` slot draws other choices in place of the
 * palettes, and `label` and `summary` word the row's name and what it stands
 * on, which the neutral role gives its presets.
 */
const props = defineProps<{
  role: DesignRole;
  palette: string | undefined;
  palettes: readonly DesignPalette[];
  /** The colour the role was made from as typed, else its 500 step. */
  color: string | undefined;
  shades: Partial<Record<PaletteStep, string>>;
  edited: readonly PaletteStep[];
  disabled: boolean;
  /** The row's name in place of the role's. */
  label?: string;
  /** What the closed row says the role stands on, in place of its palette's name. */
  summary?: string;
}>();
const isOpen = defineModel<boolean>("open", { required: true });
const emit = defineEmits<{
  pick: [palette: string];
  color: [hex: string];
  shade: [step: PaletteStep, hex: string];
  reset: [];
}>();
const { t } = useI18n();
const K = "dms.mockup.design_system";

const text = ref(props.color ?? "");
watch(
  () => props.color,
  (value) => (text.value = value ?? ""),
);
const name = computed(() => props.label ?? t(`${K}.role_${props.role}`));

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
    <div class="flex items-center gap-2 px-2 py-1">
      <DesignColorField
        v-model="text"
        :value="color"
        :label="t(`${K}.role_color`, { role: name })"
        :picker-label="t(`${K}.role_color_picker`, { role: name })"
        :disabled="disabled"
        :data-dms-design-role-color="role"
        @commit="emit('color', $event)"
      />
      <DmsRowButton
        class="min-w-0 flex-1 gap-2 rounded-md px-1.5 py-1"
        :aria-expanded="isOpen"
        :aria-controls="panelId"
        @click="isOpen = !isOpen"
      >
        <span class="text-default flex-1 shrink-0 text-sm">{{ name }}</span>
        <span class="text-muted min-w-0 truncate text-xs">
          {{ summary ?? palette }}
        </span>
        <UIcon
          name="i-ph-caret-down"
          class="text-dimmed size-3.5 shrink-0 transition-transform"
          :class="{ 'rotate-180': isOpen }"
        />
      </DmsRowButton>
    </div>
    <div
      v-if="isOpen"
      :id="panelId"
      class="flex flex-col gap-2 px-2 pt-1 pb-2.5"
    >
      <DesignShadeRamp
        :role="role"
        :shades="shades"
        :edited="edited"
        :disabled="disabled"
        @shade="(step, hex) => emit('shade', step, hex)"
        @reset="emit('reset')"
      />
      <slot name="choices">
        <div v-for="group in groups" :key="String(group.isProject)">
          <p class="text-dimmed text-2xs mb-1 font-medium">
            {{
              t(
                `dms.mockup.design_system.palettes_${group.isProject ? "project" : "all"}`,
              )
            }}
          </p>
          <div class="grid grid-cols-9 gap-1">
            <UButton
              v-for="choice in group.palettes"
              :key="choice.name"
              color="neutral"
              variant="ghost"
              class="relative aspect-square rounded-full p-0 hover:scale-110 motion-safe:transition-transform"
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
      </slot>
    </div>
  </div>
</template>
