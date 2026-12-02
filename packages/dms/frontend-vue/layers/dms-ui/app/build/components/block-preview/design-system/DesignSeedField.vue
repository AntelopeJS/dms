<script setup lang="ts">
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

function onPick(event: Event, released: boolean): void {
  if (!(event.target instanceof HTMLInputElement)) return;
  draft.value = event.target.value;
  if (released) commit(event.target.value, true);
  else emit("preview", event.target.value);
}
</script>

<template>
  <div class="flex items-center gap-2" data-dms-design-seed>
    <label
      class="ring-default focus-within:ring-primary relative size-8 shrink-0 cursor-pointer overflow-hidden rounded-full ring-1 focus-within:ring-2"
      :style="{ background: hexOf(draft) ?? value }"
    >
      <span class="sr-only">
        {{ t("dms.mockup.design_system.seed_picker") }}
      </span>
      <input
        type="color"
        class="absolute inset-0 size-full cursor-pointer opacity-0"
        :value="hexOf(draft) ?? value ?? '#000000'"
        :disabled="disabled"
        data-dms-design-seed-picker
        @input="onPick($event, false)"
        @change="onPick($event, true)"
      />
    </label>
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
