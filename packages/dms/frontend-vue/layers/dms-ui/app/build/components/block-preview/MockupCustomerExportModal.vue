<script setup lang="ts">
import { computed, ref, watch } from "vue";
import type { MockupCustomerExport } from "../../composables/block-preview/useMockupCustomerExport";

/**
 * Export for a customer: asks where the customer's comments are sent, then
 * shows how far the export is. It goes on with the dialog closed.
 */
const props = defineProps<{ exporting: MockupCustomerExport }>();

const { t } = useI18n();
const { isOpen, address, isAddress, isExporting, isWriting, progress, run } =
  props.exporting;

const isRefused = ref(false);
watch([address, isOpen], () => {
  isRefused.value = false;
});

function start(): void {
  isRefused.value = !isAddress();
  void run();
}

const status = computed(() => {
  if (isWriting.value) return t("dms.mockup.customer_export.writing");
  if (!progress.value) return t("dms.mockup.customer_export.starting");
  return t("dms.mockup.customer_export.drawing", { ...progress.value });
});
</script>

<template>
  <UModal
    v-model:open="isOpen"
    :content="{ 'data-dms-chrome': '' }"
    :title="t('dms.mockup.customer_export.title')"
    :description="t('dms.mockup.customer_export.description')"
  >
    <template #body>
      <div
        v-if="isExporting"
        class="flex flex-col gap-2"
        role="status"
        data-dms-mockup-customer-export-progress
      >
        <span class="text-default text-sm">{{ status }}</span>
        <UProgress
          :model-value="isWriting ? undefined : (progress?.drawn ?? undefined)"
          :max="progress?.total ?? 1"
          size="sm"
        />
        <span class="text-muted text-xs">
          {{ t("dms.mockup.customer_export.goes_on") }}
        </span>
      </div>
      <form v-else id="dms-mockup-customer-export" @submit.prevent="start">
        <UFormField
          :label="t('dms.mockup.customer_export.address')"
          :help="t('dms.mockup.customer_export.address_help')"
          :error="isRefused && t('dms.mockup.customer_export.address_invalid')"
        >
          <UInput
            v-model="address"
            type="text"
            inputmode="email"
            autocomplete="email"
            class="w-full"
            autofocus
            data-dms-mockup-customer-export-address
          />
        </UFormField>
      </form>
    </template>
    <template #footer>
      <div class="flex w-full justify-end gap-2">
        <UButton color="neutral" variant="ghost" @click="isOpen = false">
          {{ t("dms.mockup.close") }}
        </UButton>
        <UButton
          v-if="!isExporting"
          type="submit"
          form="dms-mockup-customer-export"
          icon="i-ph-file-html"
          data-dms-mockup-customer-export-run
        >
          {{ t("dms.mockup.customer_export.run") }}
        </UButton>
      </div>
    </template>
  </UModal>
</template>
