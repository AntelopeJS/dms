<script setup lang="ts">
import { COMMAND_PALETTE_FUSE_OPTIONS } from "../../../utils/commandPaletteSearchText";
import type { MockupWorkbench } from "../../composables/block-preview/useMockupWorkbench";

/**
 * The search of one mockup, drawn as the dashboard's command palette is, over
 * the mockup's own pages, blocks, components, tables and comments. Ctrl K and
 * the top bar's button open it; the dashboard's palette is not mounted on the
 * viewer's page, so the key has this one alone. Closed by a pick of a
 * component, it leaves the keyboard to the Design system canvas.
 */
const props = defineProps<{ workbench: MockupWorkbench }>();

const { t } = useI18n();
const { isOpen, searchTerm, groups, onCloseAutoFocus } =
  props.workbench.search;
const fuse = COMMAND_PALETTE_FUSE_OPTIONS;
const CONTENT = {
  "data-dms-chrome": "",
  "data-dms-mockup-search-dialog": "",
  onCloseAutoFocus,
};
</script>

<template>
  <UDashboardSearch
    v-model:open="isOpen"
    v-model:search-term="searchTerm"
    :groups="groups"
    :fuse="fuse"
    :color-mode="false"
    preserve-group-order
    :content="CONTENT"
    :title="t('dms.mockup.search.title')"
    :description="t('dms.mockup.search.description')"
    :placeholder="t('dms.mockup.search.placeholder')"
  >
    <template #footer>
      <span class="inline-flex items-center gap-1.5">
        <UKbd value="↑" size="sm" />
        <UKbd value="↓" size="sm" />
        {{ t("dms.mockup.search.footer_navigate") }}
      </span>
      <span class="inline-flex items-center gap-1.5">
        <UKbd value="↵" size="sm" />
        {{ t("dms.mockup.search.footer_open") }}
      </span>
      <span class="inline-flex items-center gap-1.5">
        <UKbd value="Esc" size="sm" />
        {{ t("dms.mockup.search.footer_close") }}
      </span>
    </template>
  </UDashboardSearch>
</template>
