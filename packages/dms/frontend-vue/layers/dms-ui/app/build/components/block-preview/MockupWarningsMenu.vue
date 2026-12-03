<script setup lang="ts">
import { ref } from "vue";
import type { MockupWarning } from "../../utils/mockup";

defineProps<{
  warnings: readonly MockupWarning[];
}>();
const emit = defineEmits<{
  select: [warning: MockupWarning];
}>();

const { t } = useI18n();
const isOpen = ref(false);

function pick(warning: MockupWarning): void {
  isOpen.value = false;
  emit("select", warning);
}
</script>

<template>
  <UPopover v-model:open="isOpen" :content="{ align: 'start' }">
    <UButton
      size="xs"
      color="warning"
      variant="subtle"
      trailing-icon="i-ph-caret-down"
      data-dms-mockup-warning-count
    >
      {{ t("dms.mockup.warnings", { count: warnings.length }) }}
    </UButton>
    <template #content>
      <div
        class="flex max-h-96 w-96 flex-col overflow-y-auto p-1"
        data-dms-mockup-warnings
      >
        <p class="text-muted px-2 py-1.5 text-xs">
          {{ t("dms.mockup.warnings_hint") }}
        </p>
        <button
          v-for="(warning, index) in warnings"
          :key="`${warning.path}:${index}`"
          type="button"
          class="hover:bg-elevated focus-visible:bg-elevated flex flex-col gap-0.5 rounded-md px-2 py-1.5 text-start text-sm outline-none"
          data-dms-mockup-warning-item
          @click="pick(warning)"
        >
          <span class="text-highlighted">{{ warning.message }}</span>
          <span v-if="warning.fix" class="text-muted text-xs">
            {{ t("dms.mockup.warning_fix", { fix: warning.fix }) }}
          </span>
          <code class="text-warning text-xs break-all">
            {{ warning.block ?? (warning.path || "/") }}
          </code>
        </button>
      </div>
    </template>
  </UPopover>
</template>
