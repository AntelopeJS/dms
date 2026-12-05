<script setup lang="ts">
import { useEventListener } from "@vueuse/core";
import { ref, watch } from "vue";

const HEX = /^#[\da-f]{6}$/i;

/**
 * A seed colour (D39): a swatch that opens the browser's colour picker and
 * the hex beside it. Dragging in the picker draws each colour without
 * writing it; letting go commits the colour let go on, and Enter in the hex
 * commits any other colour than `value`.
 */
const props = defineProps<{
  /** The primary colour `design/` holds, as `#rrggbb`. */
  value: string | undefined;
  disabled?: boolean;
}>();
const emit = defineEmits<{ preview: [hex: string]; commit: [hex: string] }>();
const { t } = useI18n();

const draft = ref(props.value ?? "");
watch(
  () => props.value,
  (value) => (draft.value = value ?? ""),
);

function hexOf(text: string): string | undefined {
  const hex = text.startsWith("#") ? text : `#${text}`;
  return HEX.test(hex) ? hex.toLowerCase() : undefined;
}

function commit(text: string, released: boolean): void {
  const hex = hexOf(text);
  if (!hex) {
    draft.value = props.value ?? "";
    return;
  }
  draft.value = hex;
  if (released || hex !== props.value) emit("commit", hex);
}

/** Whether a colour was drawn without being written, which the pointer letting go commits. */
let isDragging = false;

function onPick(hex: string): void {
  draft.value = hex;
  isDragging = true;
  emit("preview", hex);
}

/** Writes the colour drawn since the last write: the pointer let go, or the picker closed after a keyboard change. */
function flush(): void {
  if (!isDragging) return;
  isDragging = false;
  commit(draft.value, true);
}

useEventListener(window, "pointerup", flush);
</script>

<template>
  <div class="flex items-center gap-2" data-dms-design-seed>
    <UPopover @update:open="(open: boolean) => open || flush()">
      <UButton
        color="neutral"
        variant="ghost"
        class="ring-default size-8 shrink-0 rounded-full p-0 ring-1 hover:bg-transparent"
        :style="{ background: hexOf(draft) ?? value }"
        :disabled="disabled"
        :aria-label="t('dms.mockup.design_system.seed_picker')"
        data-dms-design-seed-picker
      />
      <template #content>
        <UColorPicker
          class="p-2"
          data-dms-design-seed-color
          :model-value="hexOf(draft) ?? value"
          :disabled="disabled"
          @update:model-value="onPick"
        />
      </template>
    </UPopover>
    <UInput
      v-model="draft"
      size="sm"
      class="w-28 font-mono"
      :disabled="disabled"
      :aria-label="t('dms.mockup.design_system.seed')"
      :aria-invalid="draft !== '' && !hexOf(draft)"
      spellcheck="false"
      data-dms-design-seed-hex
      @keydown.enter.prevent="commit(draft, false)"
      @blur="commit(draft, false)"
    />
  </div>
</template>
