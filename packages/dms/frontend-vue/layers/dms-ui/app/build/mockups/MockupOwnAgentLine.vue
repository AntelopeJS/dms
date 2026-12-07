<script setup lang="ts">
/**
 * One line under the New mockup button of the Mockups page: mockups can be
 * worked with the developer's own coding agent too, and a link that opens how.
 */
const emit = defineEmits<{ open: [] }>();

const { t } = useI18n();
</script>

<template>
  <p class="text-muted text-center text-xs" data-dms-mockup-own-agent-line>
    {{ t("dms.mockup.agent_page_hint") }}
    <UButton
      variant="link"
      size="xs"
      class="p-0"
      data-dms-mockup-own-agent-link
      @click="emit('open')"
    >
      {{ t("dms.mockup.agent_page_link") }}
    </UButton>
  </p>
</template>
