<script setup lang="ts">
import { computed } from "vue";
import type { PresetChange } from "../../../composables/block-preview/useDesignRoleColors";

/** Asks before a preset replaces the shades of a role edited by hand: the role and the palette, and that undo brings them back. */
const props = defineProps<{ change: PresetChange }>();
const emit = defineEmits<{ confirm: []; cancel: [] }>();
const { t } = useI18n();
const K = "dms.mockup.design_system";

const role = computed(() =>
  t(
    `${K}.role_${props.change.kind === "neutral" ? "neutral" : props.change.role}`,
  ),
);
const palette = computed(() => props.change.palette ?? t(`${K}.neutral_dms`));
</script>

<template>
  <UModal
    :open="true"
    :title="t(`${K}.preset_confirm_title`)"
    :description="t(`${K}.preset_confirm_description`, { role, palette })"
    :content="{ 'data-dms-chrome': '' }"
    @update:open="(open: boolean) => open || emit('cancel')"
  >
    <template #body>
      <p class="text-default text-sm" data-dms-design-preset-confirm>
        {{ t(`${K}.preset_confirm_description`, { role, palette }) }}
      </p>
    </template>
    <template #footer>
      <div class="flex w-full items-center justify-end gap-2">
        <UButton
          color="neutral"
          variant="ghost"
          :label="t(`${K}.preset_confirm_cancel`)"
          data-dms-design-preset-cancel
          @click="emit('cancel')"
        />
        <UButton
          color="neutral"
          :label="t(`${K}.preset_confirm_replace`)"
          data-dms-design-preset-replace
          @click="emit('confirm')"
        />
      </div>
    </template>
  </UModal>
</template>
