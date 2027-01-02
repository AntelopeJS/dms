<script setup lang="ts">
import { computed, defineAsyncComponent, onMounted, ref, watch } from "vue";
import { useMockupWorkbench } from "../../composables/block-preview/useMockupWorkbench";
import {
  SIDE_PANEL_ROOM_CLASS,
  useSidePanelHeaderRef,
} from "../../composables/layout/sidePanelState";
import type { MockupWidth } from "../../utils/mockup";
import { drawnModes, type MockupMode } from "../../utils/mockupModes";
import MockupBuildReturnBar from "./build-page/MockupBuildReturnBar.vue";
import { MOCKUP_MODE_VIEWS } from "./mockupModeViews";
import MockupOwnAgentModal from "../../mockups/MockupOwnAgentModal.vue";
import MockupCustomerExportModal from "./MockupCustomerExportModal.vue";
import MockupCustomerImportModal from "./MockupCustomerImportModal.vue";
import MockupPlacementChip from "./MockupPlacementChip.vue";
import MockupPromptModal from "./MockupPromptModal.vue";
import MockupReplaceModal from "./MockupReplaceModal.vue";
import MockupSearch from "./MockupSearch.vue";
import MockupSectionDeleteModal from "./MockupSectionDeleteModal.vue";
import MockupShortcutsModal from "./MockupShortcutsModal.vue";
import MockupStagingConnectModal from "./MockupStagingConnectModal.vue";
import MockupStatusBanners from "./MockupStatusBanners.vue";
import MockupTopBar from "./MockupTopBar.vue";

/**
 * The mockup studio shell: top bar, status and build-return banners, the
 * active mode view (`pages`, `design`, or `build`), search, and dialogs.
 * Each opened mode stays mounted, hidden, while another shows so its page
 * previews do not reload; non-Pages modes mount once hydrated in the browser.
 * The active mode and selected component live in the URL.
 */
const props = defineProps<{
  name: string;
  initialWidth?: MockupWidth;
  /** The tenant SaaS mode starts on, as the page's query names it. */
  initialTenant?: string;
}>();

const DesignStartModal = defineAsyncComponent(
  () => import("./design-system/start/DesignStartModal.vue"),
);

const workbench = useMockupWorkbench(props);
const {
  mode,
  editor,
  hasRequestFailed,
  history,
  handoff,
  showsShortcuts,
  replacing,
  catalog,
  editing,
  sections,
  design,
  designStart,
  canvasScheme,
  showsAgent,
  prompts,
  title,
  pages,
  customerExport,
  customerImport,
} = workbench;
const headerRef = useSidePanelHeaderRef();
const { t } = useI18n();
useHead({
  title: computed(() => `${title.value} · ${t("dms.mockup.studio.name")}`),
});

const opened = ref<ReadonlySet<MockupMode>>(new Set([mode.value]));
watch(mode, (shown) => (opened.value = new Set([...opened.value, shown])));
const isMounted = ref(false);
onMounted(() => (isMounted.value = true));
const drawn = computed(() => drawnModes(opened.value, isMounted.value));
const hasOpenedDesignStart = ref(designStart.isOpen.value);
watch(
  () => designStart.isOpen.value,
  (isOpen) => (hasOpenedDesignStart.value ||= isOpen),
);
</script>

<template>
  <div
    class="bg-default flex h-dvh flex-col"
    data-dms-mockup-viewer
    data-dms-chrome
  >
    <MockupTopBar ref="headerRef" :workbench="workbench" />
    <div class="flex min-h-0 flex-1 flex-col" :class="SIDE_PANEL_ROOM_CLASS">
      <MockupStatusBanners
        :has-save-failed="editor.hasFailed.value"
        :has-request-failed="hasRequestFailed"
        :history="history"
      />
      <MockupBuildReturnBar :workbench="workbench" />
      <template v-for="view in drawn" :key="view">
        <component
          :is="MOCKUP_MODE_VIEWS[view]"
          v-show="view === mode"
          :workbench="workbench"
          :data-dms-mockup-mode-view="view"
        />
      </template>
    </div>
    <MockupPlacementChip
      v-if="editing.placing.value"
      :name="editing.placing.value.name"
    />
    <MockupPromptModal v-model:prompt="handoff.fallback.value" />
    <MockupShortcutsModal v-model:open="showsShortcuts" />
    <MockupSectionDeleteModal
      :removing="sections.removing.value"
      @cancel="sections.cancel"
      @confirm="sections.confirm"
    />
    <MockupReplaceModal
      v-model:pointer="replacing"
      :blocks="catalog.blocks.value"
      @pick="editing.replaceWith"
    />
    <MockupSearch :workbench="workbench" />
    <MockupOwnAgentModal v-model:open="showsAgent" :prompts="prompts" />
    <MockupCustomerExportModal :exporting="customerExport" />
    <MockupCustomerImportModal :importing="customerImport" :pages="pages" />
    <MockupStagingConnectModal :connecting="customerImport.staging" />
    <DesignStartModal
      v-if="hasOpenedDesignStart"
      :flow="designStart"
      :design="design"
      :scheme="canvasScheme"
    />
  </div>
</template>
