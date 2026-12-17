<script setup lang="ts">
import { computed } from "vue";
import type { DropdownMenuItem } from "@nuxt/ui";

/**
 * The bar at the bottom of the canvas while comments are open: how many, and
 * "Resolve with AI", which hands them all to the assistant. While the
 * assistant resolves them it reads "Resolving… ↗", and the same click leads
 * to its conversation. Once a request went unclaimed, no assistant listens
 * here, and it offers the prompt to copy. Its arrow menu copies the prompt for
 * the developer's own coding agent.
 */
const props = defineProps<{
  count: number;
  /** No assistant claimed the last request. */
  isUnclaimed: boolean;
  /** The assistant resolves the comments now. */
  isResolving: boolean;
}>();
const emit = defineEmits<{ resolve: []; copyPrompt: [] }>();

const { t } = useI18n();

const menuItems = computed<DropdownMenuItem[][]>(() => [
  [
    {
      label: t("dms.mockup.agent_copy_prompt"),
      icon: "i-ph-copy",
      "data-dms-mockup-resolve-copy-prompt": "",
      onSelect: () => emit("copyPrompt"),
    },
  ],
]);

const label = computed(() => {
  if (props.isResolving) return t("dms.mockup.resolve_running");
  return props.isUnclaimed
    ? t("dms.mockup.copy_prompt")
    : t("dms.mockup.resolve_ai");
});
</script>

<template>
  <div
    v-if="count > 0"
    class="border-default bg-default rounded-pill border-thin flex items-center gap-3 py-1.5 ps-4 pe-1.5 text-sm shadow-lg"
    data-dms-mockup-resolve-bar
  >
    <span class="text-default" data-dms-mockup-open-count>
      {{ t("dms.mockup.open_comments", { count }, count) }}
    </span>
    <div class="flex items-center">
      <UButton
        size="sm"
        class="rounded-s-pill rounded-e-none"
        :icon="isUnclaimed ? 'i-ph-copy' : 'i-ph-sparkle'"
        data-dms-mockup-resolve
        @click="emit('resolve')"
      >
        {{ label }}
      </UButton>
      <UDropdownMenu
        :items="menuItems"
        :content="{ side: 'top', align: 'end' }"
      >
        <UButton
          size="sm"
          class="border-inverted/30 rounded-e-pill border-s-thin rounded-s-none"
          icon="i-ph-caret-up"
          :aria-label="t('dms.mockup.agent_copy_prompt')"
          data-dms-mockup-resolve-menu
        />
      </UDropdownMenu>
    </div>
  </div>
</template>
