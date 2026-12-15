<script setup lang="ts">
import { computed, defineAsyncComponent } from "vue";
import type { MockupWorkbench } from "../../composables/block-preview/useMockupWorkbench";
import { componentSettings } from "../../utils/designComponents";
import { registryVariantOf } from "../../utils/designTuner";
import { specCategories } from "../../utils/mockupSections";
import MockupCanvasChrome from "./MockupCanvasChrome.vue";
import MockupCanvasTools from "./MockupCanvasTools.vue";
import MockupConvertModal from "./MockupConvertModal.vue";
import MockupDrawer from "./MockupDrawer.vue";
import MockupEditLayer from "./MockupEditLayer.vue";
import MockupEditPanel from "./MockupEditPanel.vue";
import MockupEmptyState from "./MockupEmptyState.vue";
import MockupHistoryPanel from "./MockupHistoryPanel.vue";
import MockupDatabaseTableInspector from "./MockupDatabaseTableInspector.vue";
import MockupInspector from "./MockupInspector.vue";
import MockupOverview from "./MockupOverview.vue";
import MockupPinLayer from "./MockupPinLayer.vue";
import MockupReconnecting from "./MockupReconnecting.vue";
import MockupRightDrawer from "./MockupRightDrawer.vue";

const MockupDatabase = defineAsyncComponent(
  () => import("./MockupDatabase.vue"),
);

const props = defineProps<{ workbench: MockupWorkbench }>();

const { t } = useI18n();
const {
  name,
  state,
  isConnected,
  history,
  spec,
  catalog,
  replacing,
  converting,
  isReadOnly,
  title,
  pages,
  categories,
  modules,
  settings,
  issues,
  warnings,
  requestedPage,
  openPage,
  currentPage,
  viewedPage,
  isOverview,
  health,
  isEmpty,
  pageIndex,
  isVirtual,
  isStoreOpen,
  database,
  previewSrc,
  tenant,
  sidebars,
  syncBuild,
  viewerTool,
  handoff,
  runs,
  handOff,
  resolveComments,
  copy,
  locks,
  editing,
  overview,
  pins,
  isPreviewing,
  toolMode,
  activation,
  sections,
  canEdit,
  showsRight,
  panels,
  previewVariables,
  canvasScheme,
  canvasValues,
} = props.workbench;
const {
  elements: { preview, canvas, stage },
  sketchStates,
  canvasBindings,
  frameWidth,
  scale,
  previewStyle,
  boxStyle,
  stageStyle,
  onCanvasClick,
  picked,
} = props.workbench.frame;
const DS = "dms.mockup.design_system";
const right = computed(() =>
  history.isOpen.value
    ? {
        label: "dms.mockup.history",
        open: "dms.mockup.history_open",
        close: "dms.mockup.history_hide",
        icon: "i-ph-clock-counter-clockwise",
        short: "dms.mockup.history",
      }
    : {
        label: "dms.mockup.inspector",
        open: "dms.mockup.inspector_open",
        close: "dms.mockup.inspector_close",
        icon: "i-ph-sliders-horizontal",
        short: "dms.mockup.inspector",
      },
);
/** The DB explorer is on its Diagram view: the right panel inspects the selected table. */
const isTableInspected = computed(
  () => database.isOpen.value && database.view.value === "diagram",
);
const selectedTable = computed(() =>
  database.tables.value.find(
    (candidate) => candidate.name === database.table.value,
  ),
);
const selectedRows = computed(() => {
  const name = selectedTable.value?.name;
  return name !== undefined && Object.hasOwn(database.rows.value, name)
    ? (database.rows.value[name] ?? [])
    : [];
});
const tuneLabel = computed(() => {
  const atom = picked.value?.atom.atom;
  return atom
    ? t(`${DS}.tuner.tune_atom`, { atom: t(`${DS}.atom_${atom}`) })
    : undefined;
});

function tune(): void {
  const found = picked.value?.atom;
  if (!found) return;
  const settings = componentSettings(
    props.workbench.design.snapshot.value?.document,
  );
  props.workbench.components.land(
    found.atom,
    registryVariantOf(found.atom, found.variant, settings),
  );
}
</script>

<template>
  <div class="flex min-h-0 flex-1">
    <MockupDrawer
      v-if="canEdit && spec"
      side="left"
      :layout="panels.layouts.left"
      :label="t('dms.mockup.edit_panel')"
      :open-label="t('dms.mockup.edit_panel_open')"
      :close-label="t('dms.mockup.edit_panel_close')"
      icon="i-ph-pencil-simple"
      :short-label="t('dms.mockup.edit_panel_short')"
      shortcut="left_panel"
      :resize-label="t('dms.mockup.panel_resize')"
    >
      <MockupEditPanel
        :blocks="catalog.blocks.value"
        :has-catalog-failed="catalog.hasFailed.value"
        :rows="editing.rows.value"
        :selection="editing.selection.value"
        :layers="editing.layers"
        :pages="spec.pages"
        :categories="specCategories(spec)"
        :current-page="viewedPage?.id"
        @arm="editing.armPlacing"
        @drag-start="(type) => (editing.drag.value = { kind: 'add', type })"
        @drag-end="editing.drag.value = undefined"
        @select="editing.selectBlock"
        @open="(id) => (requestedPage = id)"
        @edit="editing.edit"
        @section="sections.write"
      />
    </MockupDrawer>
    <div class="dms-canvas-container relative min-h-0 min-w-0 flex-1">
      <main
        v-show="!isOverview || isEmpty"
        ref="canvas"
        tabindex="-1"
        class="bg-muted absolute inset-0 overflow-x-hidden overflow-y-auto overscroll-x-none bg-local px-6 pt-6 pb-24 outline-none"
        v-bind="canvasBindings"
        data-dms-mockup-canvas
        @click="onCanvasClick"
      >
        <MockupEmptyState
          v-if="isEmpty"
          :is-writing="!!state"
          :unreadable="state?.specUnreadable"
        />
        <div v-show="!isEmpty" class="mx-auto" :style="boxStyle">
          <div
            ref="stage"
            class="relative"
            :style="stageStyle"
            :data-dms-mockup-activation="activation.phase.value"
          >
            <img
              v-if="activation.image.value && currentPage"
              :src="activation.image.value.url"
              alt=""
              draggable="false"
              class="bg-default pointer-events-none absolute top-0 left-0 block max-w-none rounded-md select-none"
              :style="{ width: `${frameWidth}px` }"
              :data-dms-mockup-activation-capture="currentPage.id"
            />
            <iframe
              ref="preview"
              :key="activation.hasDocument.value ? previewSrc : ''"
              class="bg-default ring-default relative block rounded-md ring-1"
              :class="activation.frameClass.value"
              :src="activation.hasDocument.value ? previewSrc : undefined"
              :title="t('dms.mockup.frame_title')"
              :style="previewStyle"
            />
            <MockupEditLayer
              v-if="spec && !isReadOnly && !isPreviewing && !isVirtual"
              :editing="editing"
              :is-blocked="!!locks.blocker.value"
              :scale="scale"
              :tune="tuneLabel"
              :viewport="canvas"
              @tune="tune"
            />
            <MockupPinLayer
              v-if="currentPage && !isStoreOpen && !isOverview"
              :pins="pins"
              :page="currentPage.id"
              :scale="scale"
            />
            <div
              v-if="viewerTool.isHand.value"
              class="absolute inset-0 z-40"
              data-dms-mockup-page-pan
            />
          </div>
        </div>
      </main>
      <MockupOverview
        v-if="pages.length"
        v-show="isOverview && !isEmpty"
        class="absolute inset-0"
        :overview="overview"
        :pins="pins"
        :name="name"
        :tenant="tenant"
        :sidebars="sidebars"
        :pages="pages"
        :categories="categories"
        :modules="modules"
        :settings="settings"
        :navigation-title="title"
        :variables="previewVariables"
        :scheme="canvasScheme"
        :tool="viewerTool"
        :has-minimap="!database.isOpen.value"
        :built="syncBuild.relations.value"
        :syncing="syncBuild.syncing.value"
        @open="openPage"
        @sync="syncBuild.sync"
      />
      <MockupDatabase
        v-if="database.isOpen.value"
        class="absolute inset-0 z-40"
        :database="database"
        :values="canvasValues"
        :scheme="canvasScheme"
        :tool="viewerTool"
        @inspect="panels.reveal('right')"
      />
      <MockupReconnecting v-if="state && !isConnected" />
      <MockupCanvasChrome
        v-if="!database.isOpen.value"
        :is-locked="isReadOnly"
        :pins="pins"
        :mode="toolMode"
        :is-unclaimed="handoff.isUnclaimed.value"
        :is-resolving="runs.isRunning('resolve-comments')"
        :built="syncBuild.open.value"
        @sync="syncBuild.syncOpen"
        @resolve="resolveComments"
        @copy-prompt="copy('resolve-comments')"
      />
      <MockupCanvasTools :workbench="workbench" view="pages" />
    </div>
    <MockupRightDrawer
      v-if="showsRight || isTableInspected || health.isOpen.value"
      :health="health"
      :layout="panels.layouts.right"
      :label="t(right.label)"
      :open-label="t(right.open)"
      :close-label="t(right.close)"
      :icon="right.icon"
      :short-label="t(right.short)"
      shortcut="right_panel"
    >
      <MockupHistoryPanel
        v-if="history.isOpen.value"
        :versions="history.versions.value"
        :previewing="history.previewing.value?.seq"
        :is-loading="history.isLoading.value"
        :has-failed="history.hasFailed.value"
        @preview="history.preview"
        @restore="history.confirming.value = $event"
        @delete="history.confirmingDelete.value = $event"
        @close="history.close"
      />
      <MockupDatabaseTableInspector
        v-else-if="isTableInspected"
        :key="selectedTable?.name"
        :table="selectedTable"
        :rows="selectedRows"
      />
      <MockupInspector
        v-else-if="spec"
        :spec="spec"
        :page="pageIndex"
        :selection="editing.selection.value"
        :item="editing.itemSelection.value"
        :catalog="catalog.byType.value"
        :issues="issues"
        :warnings="warnings"
        :locked-by="locks.blocker.value?.name"
        :drawn="viewedPage"
        :sketch-state="
          sketchStates.of(currentPage?.id).get(editing.selection.value ?? '')
        "
        @edit="editing.edit"
        @ask-ai="handOff"
        @replace="(pointer) => (replacing = pointer)"
        @convert="(pointer) => (converting = pointer)"
        @sketch-state="
          (pointer, state) =>
            currentPage && sketchStates.pick(currentPage.id, pointer, state)
        "
      />
    </MockupRightDrawer>
    <MockupConvertModal
      v-if="spec"
      v-model:pointer="converting"
      :spec="spec"
      @converted="
        (pointer, node) => editing.edit({ kind: 'replaceNode', pointer, node })
      "
    />
  </div>
</template>
