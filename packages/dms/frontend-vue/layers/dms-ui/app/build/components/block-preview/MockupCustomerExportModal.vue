<script setup lang="ts">
import { computed, ref, watch } from "vue";
import type { MockupCustomerExport } from "../../composables/block-preview/useMockupCustomerExport";

/**
 * Export for a customer: asks where the customer's comments are sent and,
 * when the mockup has spaces, which one the file is for, then shows how far
 * the export is. It goes on with the dialog closed. Publish for the staging
 * puts the same file on the staging, and needs no address.
 */
const props = defineProps<{ exporting: MockupCustomerExport }>();

const { t } = useI18n();
const {
  isOpen,
  address,
  isAddress,
  space,
  spaces,
  isExporting,
  isWriting,
  isPublishing,
  progress,
  run,
  publish,
} = props.exporting;

/** The value of the choice of every space, which no space id can be. */
const EVERY_SPACE = "\u0000every";
const spaceItems = computed(() => [
  { label: t("dms.mockup.customer_export.space_all"), value: EVERY_SPACE },
  ...spaces.value.map(({ id, title }) => ({ label: title, value: id })),
]);
const pickedSpace = computed({
  get: () => space.value ?? EVERY_SPACE,
  set: (picked: string) => {
    space.value = picked === EVERY_SPACE ? undefined : picked;
  },
});

const isRefused = ref(false);
watch([address, isOpen], () => {
  isRefused.value = false;
});

function start(): void {
  isRefused.value = !isAddress();
  void run();
}

const status = computed(() => {
  if (isWriting.value) {
    return t(
      isPublishing.value
        ? "dms.mockup.customer_export.publishing"
        : "dms.mockup.customer_export.writing",
    );
  }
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
      <form
        v-else
        id="dms-mockup-customer-export"
        class="flex flex-col gap-4"
        @submit.prevent="start"
      >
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
        <UFormField
          v-if="spaces.length > 1"
          :label="t('dms.mockup.customer_export.space')"
          :help="t('dms.mockup.customer_export.space_help')"
        >
          <USelect
            v-model="pickedSpace"
            :items="spaceItems"
            class="w-full"
            data-dms-mockup-customer-export-space
          />
        </UFormField>
        <p class="text-muted text-xs">
          {{ t("dms.mockup.customer_export.publish_hint") }}
        </p>
      </form>
    </template>
    <template #footer>
      <div class="flex w-full justify-end gap-2">
        <UButton color="neutral" variant="ghost" @click="isOpen = false">
          {{ t("dms.mockup.close") }}
        </UButton>
        <UButton
          v-if="!isExporting"
          color="neutral"
          variant="outline"
          icon="i-lucide-cloud-upload"
          data-dms-mockup-customer-export-publish
          @click="publish"
        >
          {{ t("dms.mockup.customer_export.publish") }}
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
