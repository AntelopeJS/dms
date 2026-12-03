<script setup lang="ts">
import { computed } from "vue";
import type { FontSlot } from "../../../utils/designSystemEdits";

/** The DMS default's font of each slot, which picking it gives back. */
const DEFAULT_ID = "default";

const FALLBACKS: Record<FontSlot, readonly string[]> = {
  sans: ["ui-sans-serif", "system-ui", "sans-serif"],
  mono: ["ui-monospace", "SF Mono", "Menlo", "monospace"],
};

/**
 * The font of one slot, from a closed list: the DMS default, the fonts the
 * builder hosts for body text, and the system stack. A pick writes the font
 * with a fallback stack after it.
 */
const props = defineProps<{
  font: FontSlot;
  /** The first family the design draws the slot in now. */
  family: string;
  /** Whether the project sets the slot itself. */
  isOwn: boolean;
  hostedFonts: readonly string[];
  disabled: boolean;
}>();
const emit = defineEmits<{ pick: [stack: readonly string[] | null] }>();
const { t } = useI18n();

const stacks = computed(() => {
  const families = props.font === "sans" ? props.hostedFonts : [];
  return new Map<string, readonly string[]>([
    ...families.map((family): [string, readonly string[]] => [
      family,
      [family, ...FALLBACKS[props.font]],
    ]),
    ["system", FALLBACKS[props.font]],
  ]);
});
const items = computed(() => [
  {
    value: DEFAULT_ID,
    label: t("dms.mockup.design_system.font_default"),
    family: undefined,
  },
  ...[...stacks.value].map(([value, stack]) => ({
    value,
    label:
      value === "system" ? t("dms.mockup.design_system.font_system") : value,
    family: stack
      .map((name) => (/\s/.test(name) ? `"${name}"` : name))
      .join(", "),
  })),
]);
const model = computed({
  get: () => {
    if (!props.isOwn) return DEFAULT_ID;
    return stacks.value.has(props.family) ? props.family : "system";
  },
  set: (value: string) =>
    emit(
      "pick",
      value === DEFAULT_ID ? null : (stacks.value.get(value) ?? null),
    ),
});
</script>

<template>
  <div class="flex items-center gap-2" :data-dms-design-font="font">
    <span class="text-muted w-14 shrink-0 text-xs">
      {{ t(`dms.mockup.design_system.font_${font}`) }}
    </span>
    <USelect
      v-model="model"
      :items="items"
      size="sm"
      class="min-w-0 flex-1"
      :disabled="disabled"
      :content="{ 'data-dms-chrome': '' }"
    >
      <template #item-label="{ item }">
        <span :style="{ fontFamily: item.family }">{{ item.label }}</span>
      </template>
    </USelect>
  </div>
</template>
