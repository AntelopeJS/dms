<script setup lang="ts">
import { computed, ref, watch } from "vue";
import type { FontSlot } from "../../../utils/designSystemEdits";

/** The DMS default's font of each slot, which picking it gives back. */
const DEFAULT_ID = "default";
const SYSTEM_ID = "system";
const GOOGLE_ID = "google";

const FALLBACKS: Record<FontSlot, readonly string[]> = {
  sans: ["ui-sans-serif", "system-ui", "sans-serif"],
  heading: ["ui-sans-serif", "system-ui", "sans-serif"],
  mono: ["ui-monospace", "SF Mono", "Menlo", "monospace"],
};

/**
 * The font of one slot: the DMS default, which names the family it gives
 * (for headings, the family the body uses now), the fonts the builder hosts
 * for text, the system stack, or any Google Fonts family typed in, which the
 * builder fetches into `design/fonts/`. A hosted or Google font is written
 * alone, and the builder adds the fallbacks of its category.
 */
const props = defineProps<{
  font: FontSlot;
  /** The first family the design draws the slot in now. */
  family: string;
  /** The family the DMS default draws the slot in, which the default entry names. */
  defaultFamily: string;
  /** Whether the project sets the slot itself. */
  isOwn: boolean;
  hostedFonts: readonly string[];
  disabled: boolean;
}>();
const emit = defineEmits<{ pick: [stack: readonly string[] | null] }>();
const { t } = useI18n();

const typing = ref(false);
const typed = ref("");

const stacks = computed(() => {
  const own =
    props.isOwn && !FALLBACKS[props.font].includes(props.family)
      ? [props.family]
      : [];
  const families = props.font === "mono" ? own : [...props.hostedFonts, ...own];
  return new Map<string, readonly string[]>([
    ...[...new Set(families)].map((family): [string, readonly string[]] => [
      family,
      [family],
    ]),
    [SYSTEM_ID, FALLBACKS[props.font]],
  ]);
});
const items = computed(() => [
  {
    value: DEFAULT_ID,
    label: t("dms.mockup.design_system.font_default", {
      font: props.defaultFamily,
    }),
    family: undefined,
  },
  ...[...stacks.value].map(([value, stack]) => ({
    value,
    label:
      value === SYSTEM_ID ? t("dms.mockup.design_system.font_system") : value,
    family: stack
      .map((name) => (/\s/.test(name) ? `"${name}"` : name))
      .join(", "),
  })),
  {
    value: GOOGLE_ID,
    label: t("dms.mockup.design_system.font_google"),
    family: undefined,
  },
]);
const model = computed({
  get: () => {
    if (typing.value) return GOOGLE_ID;
    if (!props.isOwn) return DEFAULT_ID;
    return stacks.value.has(props.family) ? props.family : SYSTEM_ID;
  },
  set: (value: string) => {
    typing.value = value === GOOGLE_ID;
    if (typing.value) return;
    emit(
      "pick",
      value === DEFAULT_ID ? null : (stacks.value.get(value) ?? null),
    );
  },
});

watch(
  () => props.family,
  () => {
    typing.value = false;
    typed.value = "";
  },
);

function useTyped(): void {
  const family = typed.value.trim().replace(/\s+/g, " ");
  if (family === "") return;
  emit("pick", [family]);
  if (family === props.family) typing.value = false;
}
</script>

<template>
  <div class="flex flex-col gap-1.5" :data-dms-design-font="font">
    <div class="flex items-center gap-2">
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
    <form
      v-if="typing"
      class="flex items-center gap-2 ps-16"
      data-dms-design-google-font
      @submit.prevent="useTyped"
    >
      <UInput
        v-model="typed"
        size="sm"
        class="min-w-0 flex-1"
        autofocus
        :disabled="disabled"
        :placeholder="t('dms.mockup.design_system.font_google_placeholder')"
      />
      <UButton
        type="submit"
        size="sm"
        color="neutral"
        variant="soft"
        :disabled="disabled || typed.trim() === ''"
        :label="t('dms.mockup.design_system.font_google_use')"
      />
    </form>
  </div>
</template>
