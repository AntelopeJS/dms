<script setup lang="ts">
import { computed, ref, watch } from "vue";

/**
 * A request to the agent, the same wherever the editor offers one: what it
 * is about as a chip, a text that grows with its lines, Enter to send and
 * Shift+Enter for a new line, and a send button that waits for some text. A
 * new subject clears what was typed for the last one.
 */
const props = withDefaults(
  defineProps<{
    /** What the request is about, as the chip and the placeholder name it. */
    subject: string;
    icon?: string;
  }>(),
  { icon: "i-ph-squares-four" },
);
const emit = defineEmits<{ send: [text: string] }>();
const { t } = useI18n();
const K = "dms.mockup.design_system.composer";

const text = ref("");
const canSend = computed(() => text.value.trim().length > 0);

function send(): void {
  if (!canSend.value) return;
  emit("send", text.value.trim());
  text.value = "";
}

function onKeydown(event: KeyboardEvent): void {
  if (event.key !== "Enter" || event.shiftKey || event.isComposing) return;
  event.preventDefault();
  send();
}

watch(
  () => props.subject,
  () => {
    text.value = "";
  },
);
</script>

<template>
  <form
    class="bg-default ring-accented focus-within:ring-primary flex flex-col rounded-xl shadow-xs ring-1 transition-shadow focus-within:ring-2"
    data-dms-composer
    @submit.prevent="send"
  >
    <UTextarea
      v-model="text"
      class="w-full"
      variant="none"
      :rows="2"
      :maxrows="8"
      autoresize
      :maxlength="1800"
      :placeholder="t(`${K}.placeholder`, { subject })"
      :aria-label="t(`${K}.label`, { subject })"
      :ui="{
        base: 'resize-none px-3 pt-2.5 pb-1 text-sm leading-relaxed placeholder:text-muted',
      }"
      data-dms-composer-input
      @keydown="onKeydown"
    />
    <div class="flex items-center gap-2 px-2 pt-1 pb-2">
      <span
        class="bg-elevated text-toned inline-flex min-w-0 items-center gap-1 rounded-full py-0.5 ps-1.5 pe-2 text-xs"
        data-dms-composer-subject
      >
        <UIcon :name="icon" class="text-muted size-3.5 shrink-0" />
        <span class="truncate">{{ subject }}</span>
      </span>
      <UButton
        type="submit"
        class="ms-auto rounded-full"
        size="sm"
        icon="i-ph-arrow-up-bold"
        :color="canSend ? 'primary' : 'neutral'"
        :variant="canSend ? 'solid' : 'soft'"
        :disabled="!canSend"
        :aria-label="t(`${K}.send`)"
        data-dms-composer-send
      />
    </div>
  </form>
</template>
