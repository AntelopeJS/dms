<script setup lang="ts">
import { computed } from "vue";
import type { MockupVersions } from "../../composables/block-preview/useMockupVersions";
import MockupVersionBanner from "./MockupVersionBanner.vue";

const { history } = defineProps<{
  hasSaveFailed: boolean;
  hasRequestFailed: boolean;
  history: MockupVersions;
}>();

const { t } = useI18n();

const { confirming, confirmingDelete, confirmingDesign, restoresDesign } =
  history;
const isConfirmingDelete = computed({
  get: () => confirmingDelete.value !== undefined,
  set: (open) => {
    if (!open) confirmingDelete.value = undefined;
  },
});
const isConfirming = computed({
  get: () => confirming.value !== undefined,
  set: (open) => {
    if (!open) confirming.value = undefined;
  },
});
</script>

<template>
  <UAlert
    v-if="hasSaveFailed"
    color="error"
    variant="subtle"
    icon="i-ph-warning-circle"
    :title="t('dms.mockup.save_retrying')"
    data-dms-mockup-save-retrying
  />
  <UAlert
    v-if="hasRequestFailed"
    color="error"
    variant="subtle"
    icon="i-ph-warning-circle"
    :title="t('dms.mockup.request_failed')"
  />
  <MockupVersionBanner
    v-if="history.previewing.value"
    :seq="history.previewing.value.seq"
    :has-newer="history.hasNewer.value"
    :is-restoring="history.isRestoring.value"
    @restore="confirming = history.previewing.value.seq"
    @back="history.backToCurrent"
  />
  <UModal
    v-model:open="isConfirming"
    :content="{ 'data-dms-chrome': '' }"
    :title="
      t('dms.mockup.history_restore_title', {
        number: confirming,
      })
    "
  >
    <template #body>
      <p class="text-default text-sm">
        {{ t("dms.mockup.history_restore_body") }}
      </p>
      <UCheckbox
        v-if="confirmingDesign"
        v-model="restoresDesign"
        class="mt-3"
        :label="
          t('dms.mockup.design_system.restore_design', {
            system: confirmingDesign.system,
            number: confirmingDesign.seq,
          })
        "
        data-dms-mockup-restore-design
      />
      <UAlert
        v-if="confirmingDesign?.platform && restoresDesign"
        class="mt-3"
        color="warning"
        variant="subtle"
        icon="i-ph-warning"
        :title="
          t('dms.mockup.design_system.restore_design_platform', {
            system: confirmingDesign.system,
          })
        "
        data-dms-mockup-restore-platform
      />
    </template>
    <template #footer>
      <UButton
        color="neutral"
        variant="ghost"
        data-dms-mockup-restore-cancel
        @click="confirming = undefined"
      >
        {{ t("dms.mockup.history_cancel") }}
      </UButton>
      <UButton
        color="primary"
        data-dms-mockup-restore-confirm
        @click="history.restore"
      >
        {{ t("dms.mockup.history_restore") }}
      </UButton>
    </template>
  </UModal>
  <UModal
    v-model:open="isConfirmingDelete"
    :content="{ 'data-dms-chrome': '' }"
    :title="
      t('dms.mockup.history_delete_title', {
        number: confirmingDelete,
      })
    "
  >
    <template #body>
      <p class="text-default text-sm">
        {{ t("dms.mockup.history_delete_body") }}
      </p>
    </template>
    <template #footer>
      <UButton
        color="neutral"
        variant="ghost"
        data-dms-mockup-delete-cancel
        @click="confirmingDelete = undefined"
      >
        {{ t("dms.mockup.history_cancel") }}
      </UButton>
      <UButton
        color="error"
        data-dms-mockup-delete-confirm
        @click="history.remove"
      >
        {{ t("dms.mockup.history_delete") }}
      </UButton>
    </template>
  </UModal>
</template>
