<script setup lang="ts">
/** Asks before a design system becomes the ★ platform one: the real dashboard then changes for every user, and so does each later change to it. */
const props = defineProps<{ name: string }>();
const emit = defineEmits<{ confirm: []; cancel: [] }>();
const { t } = useI18n();
const K = "dms.mockup.design_system";
</script>

<template>
  <UModal
    :open="true"
    :title="t(`${K}.platform_confirm_title`, { name: props.name })"
    :content="{ 'data-dms-chrome': '' }"
    @update:open="(open: boolean) => open || emit('cancel')"
  >
    <template #body>
      <p class="text-default text-sm" data-dms-design-platform-confirm>
        {{ t(`${K}.platform_confirm_description`, { name: props.name }) }}
      </p>
    </template>
    <template #footer>
      <div class="flex w-full items-center justify-end gap-2">
        <UButton
          color="neutral"
          variant="ghost"
          :label="t(`${K}.platform_confirm_cancel`)"
          data-dms-design-platform-cancel
          @click="emit('cancel')"
        />
        <UButton
          color="primary"
          :label="t(`${K}.set_platform`)"
          data-dms-design-platform-set
          @click="emit('confirm')"
        />
      </div>
    </template>
  </UModal>
</template>
