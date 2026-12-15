<script setup lang="ts">
import { MODE_QUERY, MOCKUP_VIEWER_PATH } from "../../../utils/mockupLinks";
import type { DesignDeleteStep } from "../../../utils/designSystemView";

/**
 * Asks before a design system is deleted, with what the deletion loses: its
 * versions and its logos. When mockups still name the system it refuses
 * instead, and lists them, each a link to that mockup's Design system mode.
 */
const props = defineProps<{ step: DesignDeleteStep }>();
const emit = defineEmits<{ confirm: []; cancel: [] }>();
const { t } = useI18n();
const K = "dms.mockup.design_system";

function mockupHref(mockup: string): string {
  return `${MOCKUP_VIEWER_PATH}?name=${encodeURIComponent(mockup)}&${MODE_QUERY}=design`;
}
</script>

<template>
  <UModal
    :open="true"
    :title="
      props.step.kind === 'confirm'
        ? t(`${K}.delete_confirm_title`, { name: props.step.name })
        : t(`${K}.delete_refused_title`, { name: props.step.name })
    "
    :content="{ 'data-dms-chrome': '' }"
    @update:open="(open: boolean) => open || emit('cancel')"
  >
    <template #body>
      <p
        v-if="props.step.kind === 'confirm'"
        class="text-default text-sm"
        data-dms-design-delete-confirm
      >
        {{
          t(
            `${K}.delete_confirm_description`,
            { count: props.step.versions },
            props.step.versions,
          )
        }}
      </p>
      <div v-else class="flex flex-col gap-2" data-dms-design-delete-refused>
        <p class="text-default text-sm">
          {{ t(`${K}.delete_refused_description`, { name: props.step.name }) }}
        </p>
        <ul class="flex flex-col gap-1">
          <li v-for="mockup in props.step.mockups" :key="mockup">
            <ULink
              raw
              class="text-primary text-sm hover:underline"
              :href="mockupHref(mockup)"
              data-dms-design-delete-mockup
            >
              {{ mockup }}
            </ULink>
          </li>
        </ul>
      </div>
    </template>
    <template #footer>
      <div class="flex w-full items-center justify-end gap-2">
        <UButton
          color="neutral"
          variant="ghost"
          :label="
            t(
              props.step.kind === 'confirm'
                ? `${K}.delete_cancel`
                : `${K}.delete_close`,
            )
          "
          data-dms-design-delete-cancel
          @click="emit('cancel')"
        />
        <UButton
          v-if="props.step.kind === 'confirm'"
          color="error"
          :label="t(`${K}.delete_confirm`)"
          data-dms-design-delete-run
          @click="emit('confirm')"
        />
      </div>
    </template>
  </UModal>
</template>
