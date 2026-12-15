<script setup lang="ts">
import { ref } from "vue";
import { colorHex } from "../../../utils/designSystemView";

/**
 * A colour typed or picked: a swatch that opens the browser's colour picker
 * and the hex beside it, `#rgb` or `#rrggbb`, with or without `#`, in any
 * case. The model is the text being edited, which a drag in the picker
 * updates without anything written. `commit` says a colour is chosen, as
 * typed with its `#`: Enter, leaving the field with another colour than
 * `value`, or closing the picker after a pick. Leaving it with text that is
 * not a colour puts `value` back.
 */
const props = defineProps<{
  /** The colour the design holds now. */
  value: string | undefined;
  /** What the field edits, for its accessible names. */
  label: string;
  pickerLabel: string;
  disabled?: boolean;
}>();
const text = defineModel<string>({ required: true });
const emit = defineEmits<{ commit: [hex: string] }>();

/** Whether the picker changed the colour since it opened, which its closing commits. */
const isPicked = ref(false);

function commit(): void {
  const hex = colorHex(text.value);
  if (!hex) {
    text.value = props.value ?? "";
    return;
  }
  text.value = hex;
  if (hex !== props.value) emit("commit", hex);
}

function onPick(hex: string | undefined): void {
  if (!hex) return;
  text.value = hex;
  isPicked.value = true;
}

function onPicker(open: boolean): void {
  if (open || !isPicked.value) return;
  isPicked.value = false;
  commit();
}
</script>

<template>
  <div class="flex items-center gap-2">
    <UPopover @update:open="onPicker">
      <UButton
        color="neutral"
        variant="ghost"
        class="ring-default size-7 shrink-0 rounded-full p-0 ring-1 hover:bg-transparent"
        :style="{ background: colorHex(text) ?? value }"
        :disabled="disabled"
        :aria-label="pickerLabel"
        data-dms-design-color-picker
      />
      <template #content>
        <LazyUColorPicker
          class="p-2"
          data-dms-design-color-pick
          :model-value="colorHex(text) ?? value"
          :disabled="disabled"
          @update:model-value="onPick"
        />
      </template>
    </UPopover>
    <UInput
      v-model="text"
      size="sm"
      class="w-24 font-mono"
      :disabled="disabled"
      :aria-label="label"
      :aria-invalid="text !== '' && !colorHex(text)"
      spellcheck="false"
      data-dms-design-color-hex
      @keydown.enter.prevent="commit"
      @blur="commit"
    />
  </div>
</template>
