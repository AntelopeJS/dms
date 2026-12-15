<script setup lang="ts">
import type { ButtonProps } from "@nuxt/ui";
import {
  PREVIEW_HEADER_ATTRIBUTE,
  PREVIEW_HEADER_SELECTED_ATTRIBUTE,
  previewHeaderSelected,
  previewPageLayout,
} from "#dms-ui/app/entries/composables/block-preview/previewNavigation";
import { useActionConfirm } from "#dms-ui/app/entries/composables/confirm/useActionConfirm";
import type {
  PreviewHeader,
  PreviewHeaderAction,
} from "#dms-ui/app/entries/utils/blockPreview";
import { previewFrameOf } from "#dms-ui/app/entries/utils/blockPreview";
import PageHeader from "./PageHeader.vue";
import { headerButtonProps } from "./headerButton";

/**
 * The page header a mockup draws above its blocks: the dashboard's own
 * `PageHeader`, fed by the spec page's fields instead of the page's layout,
 * with its buttons drawn as the page header bar draws them. A button asks
 * its confirmation, then opens the page of the mockup its target names, as
 * a row action does; one with neither does nothing. Clicking the header
 * while inspecting selects it, and it stays outlined while it is selected.
 */
const props = defineProps<{ header: PreviewHeader }>();

const DEFAULT_ICON = "i-ph-file";
/** The space under the header: `SettingsLayout`'s `header-class`, else `DashboardPageBody`'s default. */
const headerClass = computed(() =>
  previewFrameOf(previewPageLayout.value).settings ? "pb-5" : "pb-6",
);
const ACTIONS_CLASS =
  "flex w-full flex-wrap items-center gap-2 md:ms-auto md:w-auto";

const marker = computed(() => ({
  [PREVIEW_HEADER_ATTRIBUTE]: "",
  ...(previewHeaderSelected.value && {
    [PREVIEW_HEADER_SELECTED_ATTRIBUTE]: "",
  }),
}));

const { confirmAction } = useActionConfirm();

async function press(action: PreviewHeaderAction): Promise<void> {
  if (action.confirm && !(await confirmAction(action.confirm))) return;
  if (action.target) await navigateDms(action.target.url);
}

const actions = computed(() =>
  (props.header.actions ?? []).map((action): ButtonProps => ({
    ...headerButtonProps(action),
    label: action.label,
    ...((action.target || action.confirm) && {
      onClick: () => void press(action),
    }),
  })),
);
</script>

<template>
  <PageHeader
    v-bind="marker"
    :class="headerClass"
    :icon="header.icon || DEFAULT_ICON"
    :title="header.title"
    :description="header.description"
  >
    <template #actions>
      <div v-if="actions.length" :class="ACTIONS_CLASS">
        <UButton
          v-for="(button, index) in actions"
          :key="index"
          v-bind="button"
        />
      </div>
    </template>
  </PageHeader>
</template>
