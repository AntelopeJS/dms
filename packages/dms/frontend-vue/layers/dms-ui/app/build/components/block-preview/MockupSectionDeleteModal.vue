<script setup lang="ts">
import type { SectionRemoval } from "../../composables/block-preview/useMockupSectionWrites";

defineProps<{
  /** The section a deletion is asked for: its pages move to the default section. */
  removing: SectionRemoval | undefined;
}>();
const emit = defineEmits<{ cancel: []; confirm: [] }>();

const { t } = useI18n();
const { processI18n } = useTranslation();
</script>

<template>
  <UModal
    :content="{ 'data-dms-chrome': '' }"
    :open="removing !== undefined"
    :title="
      t('dms.mockup.section_delete_title', {
        title: processI18n(removing?.title ?? ''),
      })
    "
    @update:open="(open: boolean) => !open && emit('cancel')"
  >
    <template #body>
      <p class="text-muted text-sm" data-dms-mockup-section-delete-pages>
        {{
          t(
            "dms.mockup.section_delete_pages",
            { count: removing?.count ?? 0 },
            removing?.count ?? 0,
          )
        }}
      </p>
    </template>
    <template #footer>
      <div class="flex w-full justify-end gap-2">
        <UButton color="neutral" variant="ghost" @click="emit('cancel')">
          {{ t("dms.mockup.cancel") }}
        </UButton>
        <UButton
          color="error"
          data-dms-mockup-section-delete-confirm
          @click="emit('confirm')"
        >
          {{ t("dms.mockup.section_delete_confirm") }}
        </UButton>
      </div>
    </template>
  </UModal>
</template>
