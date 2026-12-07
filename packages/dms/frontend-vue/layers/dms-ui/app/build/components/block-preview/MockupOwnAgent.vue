<script setup lang="ts">
import type { OwnAgentPrompt } from "../../mockups/ownAgent";
import MockupOwnAgentPanel from "./MockupOwnAgentPanel.vue";

/**
 * The own-agent panel as the viewer shows it: a strip over the canvas, under
 * the top bar, with a button to hide it. It lists the prompts for the mockup
 * on screen.
 */
const { prompts } = defineProps<{ prompts: readonly OwnAgentPrompt[] }>();
const emit = defineEmits<{ close: [] }>();

const { t } = useI18n();
</script>

<template>
  <section
    :aria-label="t('dms.mockup.agent_title')"
    class="border-default bg-elevated max-h-[45vh] overflow-y-auto border-b px-4 py-3"
    data-dms-mockup-own-agent
  >
    <div class="mb-2 flex items-start justify-between gap-3">
      <h2 class="text-highlighted text-sm font-semibold">
        {{ t("dms.mockup.agent_title") }}
      </h2>
      <UButton
        size="xs"
        color="neutral"
        variant="ghost"
        icon="i-lucide-x"
        :aria-label="t('dms.mockup.agent_dismiss')"
        data-dms-mockup-own-agent-dismiss
        @click="emit('close')"
      />
    </div>
    <MockupOwnAgentPanel :prompts="prompts" />
  </section>
</template>
