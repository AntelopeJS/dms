<script setup lang="ts">
import { computed } from "vue";
import type { DesignVersions } from "../../../composables/block-preview/useDesignVersions";

/**
 * The confirmation of a restore on the platform's design system, which the
 * real dashboard draws: it says that the restore makes a new version and that
 * the dashboard changes at once, and restores the version once confirmed.
 */
const { versions } = defineProps<{ versions: DesignVersions }>();
const { t } = useI18n();
const K = "dms.mockup.design_system";

const { confirming, next, system } = versions;
const isConfirming = computed({
  get: () => confirming.value !== undefined,
  set: (open) => {
    if (!open) confirming.value = undefined;
  },
});
</script>

<template>
  <UModal
    v-model:open="isConfirming"
    :content="{ 'data-dms-chrome': '' }"
    :title="t(`${K}.history_restore_title`, { number: confirming })"
  >
    <template #body>
      <p class="text-default text-sm" data-dms-design-restore-body>
        {{
          t(`${K}.history_restore_body`, {
            number: confirming,
            next,
            name: system?.name ?? "",
          })
        }}
      </p>
    </template>
    <template #footer>
      <UButton
        color="neutral"
        variant="ghost"
        data-dms-design-restore-cancel
        @click="confirming = undefined"
      >
        {{ t("dms.mockup.history_cancel") }}
      </UButton>
      <UButton
        color="primary"
        data-dms-design-restore-confirm
        @click="versions.confirm"
      >
        {{ t("dms.mockup.history_restore") }}
      </UButton>
    </template>
  </UModal>
</template>
