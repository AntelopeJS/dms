<script setup lang="ts">
import { computed } from "vue";
import MockupOwnAgentPanel from "../components/block-preview/MockupOwnAgentPanel.vue";
import { ownAgentPrompts } from "./ownAgent";

/**
 * The own-agent panel in a dialog, for a page that has no mockup open: the
 * general prompts, which name a placeholder in place of the mockup's name.
 * Open while `open` is true.
 */
const open = defineModel<boolean>("open", { required: true });

const { t } = useI18n();
const prompts = computed(() => ownAgentPrompts(t, undefined));
</script>

<template>
  <UModal
    v-model:open="open"
    :title="t('dms.mockup.agent_title')"
    :description="t('dms.mockup.agent_open_hint')"
  >
    <template #body>
      <MockupOwnAgentPanel :prompts="prompts" is-general />
    </template>
    <template #footer>
      <div class="flex w-full justify-end">
        <UButton color="neutral" variant="ghost" @click="open = false">
          {{ t("dms.mockup.close") }}
        </UButton>
      </div>
    </template>
  </UModal>
</template>
