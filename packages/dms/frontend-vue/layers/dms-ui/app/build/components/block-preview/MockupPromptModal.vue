<script setup lang="ts">
import { computed } from "vue";
import { useCopyFeedback } from "../../composables/clipboard/useCopyFeedback";
import type { MockupFallback } from "../../composables/block-preview/useMockupHandoff";

/**
 * Shows a request no assistant claimed, for the developer to copy into the
 * AI tool they use, with its note on what to add there. Open while `prompt`
 * is set.
 */
const prompt = defineModel<MockupFallback | undefined>("prompt", {
  required: true,
});

const { t } = useI18n();
const { copyText, isCopied, iconOf } = useCopyFeedback();

const isOpen = computed({
  get: () => prompt.value !== undefined,
  set: (open) => {
    if (!open) prompt.value = undefined;
  },
});
</script>

<template>
  <UModal
    v-model:open="isOpen"
    :content="{ 'data-dms-chrome': '' }"
    :title="t('dms.mockup.prompt_title')"
    :description="t('dms.mockup.prompt_hint')"
  >
    <template #body>
      <p
        v-if="prompt?.note"
        class="text-default mb-3 text-sm"
        data-dms-mockup-prompt-note
      >
        {{ prompt.note }}
      </p>
      <p
        class="border-default bg-elevated text-default border-thin font-label rounded-md p-3 text-sm break-words whitespace-pre-wrap"
        data-dms-mockup-prompt
      >
        {{ prompt?.prompt }}
      </p>
    </template>
    <template #footer>
      <div class="flex w-full justify-end gap-2">
        <UButton color="neutral" variant="ghost" @click="isOpen = false">
          {{ t("dms.mockup.close") }}
        </UButton>
        <UButton
          :icon="iconOf(true)"
          data-dms-mockup-copy-prompt
          @click="prompt && copyText(prompt.prompt, true)"
        >
          {{ isCopied(true) ? t("dms.mockup.copied") : t("dms.mockup.copy") }}
        </UButton>
      </div>
    </template>
  </UModal>
</template>
