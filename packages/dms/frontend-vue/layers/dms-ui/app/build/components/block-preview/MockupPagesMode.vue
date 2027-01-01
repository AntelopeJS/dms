<script setup lang="ts">
import { computed, defineAsyncComponent } from "vue";
import type { MockupWorkbench } from "../../composables/block-preview/useMockupWorkbench";
import { useInspectorRail } from "../../composables/block-preview/useInspectorRail";
import { componentSettings } from "../../utils/designComponents";
import { registryVariantOf } from "../../utils/designTuner";
import { blockSelectionName } from "../../utils/mockupInspectorRail";
import { specCategories } from "../../utils/mockupSections";
import { nodeAt } from "../../utils/mockupSpec";
import { displayTitle } from "../../utils/mockupTitles";
import { mockupSentImageUrl } from "../../utils/mockupVersions";
import MockupCanvasChrome from "./MockupCanvasChrome.vue";
import MockupCanvasTools from "./MockupCanvasTools.vue";
import MockupConvertModal from "./MockupConvertModal.vue";
import MockupDrawer from "./MockupDrawer.vue";
import MockupEditOverlay from "./MockupEditOverlay.vue";
import MockupEditPanel from "./MockupEditPanel.vue";
import MockupEmptyState from "./MockupEmptyState.vue";
import MockupCommentsPanel from "./MockupCommentsPanel.vue";
import MockupHealthPanel from "./MockupHealthPanel.vue";
import MockupHistoryPanel from "./MockupHistoryPanel.vue";
import MockupDatabaseTableInspector from "./MockupDatabaseTableInspector.vue";
import MockupInspector from "./MockupInspector.vue";
import MockupOverview from "./MockupOverview.vue";
import MockupPinLayer from "./MockupPinLayer.vue";
import MockupReconnecting from "./MockupReconnecting.vue";

const MockupDatabase = defineAsyncComponent(
  () => import("./MockupDatabase.vue"),
);

const props = defineProps<{ workbench: MockupWorkbench }>();

const { t } = useI18n();
const baseURL = useDmsRuntimeConfig().public.dms?.baseURL;
const {
  name,
  state,
  isConnected,
  session,
  history,
  editor,
  spec,
  catalog,
  replacing,
  converting,
  isReadOnly,
  title,
  pages,
  categories,
  spaces,
  space,
  modules,
  settings,
  issues,
  warnings,
  requestedPage,
  openPage,
  currentPage,
  pageStates,
  pageState,
  pickState,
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
  panels,
  previewVariables,
  canvasScheme,
  canvasValues,
  flows,
  mode,
  comments,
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
/** The DB explorer is on its Diagram view: the right panel inspects the selected table. */
const isTableInspected = computed(
  () => database.isOpen.value && database.view.value === "diagram",
);
const selectedTable = computed(() =>
  database.tables.value.find(
    (candidate) => candidate.name === database.table.value,
  ),
);
const railOf = useInspectorRail();
const { processI18n } = useTranslation();
/** What the inspector's rail names: the table the diagram selects, else the page whose header is selected, else the block selected on the page. */
const selectionName = computed(() => {
  if (isTableInspected.value) return selectedTable.value?.name;
  if (editing.pageSelected.value) {
    const title = spec.value?.pages[pageIndex.value]?.title;
    return title === undefined
      ? undefined
      : displayTitle(title, (text) => processI18n(text));
  }
  const pointer = editing.selection.value;
  const node = pointer && spec.value ? nodeAt(spec.value, pointer) : undefined;
  if (!node) return undefined;
  return blockSelectionName(
    node,
    catalog.byType.value,
    t("dms.mockup.sketch_title"),
  );
});
const rail = computed(() => railOf(selectionName.value));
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
        :builds="syncBuild.builds.value"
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
            :data-dms-mockup-acknowledged="
              activation.isAcknowledged.value || undefined
            "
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
              class="bg-default ring-default relative block rounded-md ring"
              :class="activation.frameClass.value"
              :src="activation.hasDocument.value ? previewSrc : undefined"
              :title="t('dms.mockup.frame_title')"
              :style="previewStyle"
            />
            <MockupEditOverlay
              v-if="spec && !isReadOnly && !isPreviewing && !isVirtual"
              :selected="
                locks.blocker.value ? undefined : editing.selected.value
              "
              :can-move-up="editing.canMoveUp.value"
              :can-move-down="editing.canMoveDown.value"
              :is-dragging="!!editing.drag.value"
              :is-placing="!!editing.placing.value"
              :drop-line="editing.drop.value?.line"
              :text="editing.text.value"
              :scale="scale"
              :tune="tuneLabel"
              :viewport="canvas"
              @tune="tune"
              @move-up="editing.moveBy(-1)"
              @move-down="editing.moveBy(1)"
              @duplicate="editing.duplicate"
              @remove="editing.remove"
              @drag-start="
                editing.drag.value = editing.selection.value
                  ? {
                      kind: 'move',
                      pointer: editing.selection.value,
                      type: editing.selected.value?.label ?? '',
                    }
                  : undefined
              "
              @drag-end="editing.drag.value = undefined"
              @drag-over="editing.dragOver"
              @drag-leave="editing.drop.value = undefined"
              @drop="editing.dropAt"
              @place-hover="editing.hoverPlacing"
              @place="editing.placeAt"
              @text-commit="editing.commitText"
              @text-cancel="editing.text.value = undefined"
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
        v-model:space="space"
        class="absolute inset-0"
        :overview="overview"
        :pins="pins"
        :name="name"
        :tenant="tenant"
        :sidebars="sidebars"
        :pages="pages"
        :categories="categories"
        :spaces="spaces"
        :flows="flows.all.value"
        :modules="modules"
        :settings="settings"
        :navigation-title="title"
        :variables="previewVariables"
        :scheme="canvasScheme"
        :tool="viewerTool"
        :has-minimap="!database.isOpen.value"
        :builds="syncBuild.builds.value"
        :syncing="syncBuild.syncing.value"
        @open="(page, state) => openPage(page, undefined, state)"
        @sync="syncBuild.sync"
        @flow="flows.open"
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
        @resolve="resolveComments"
        @copy-prompt="copy('resolve-comments')"
      />
      <MockupCanvasTools :workbench="workbench" view="pages" />
      <MockupHistoryPanel
        v-if="history.isOpen.value"
        side="right"
        :versions="history.versions.value"
        :previewing="history.previewing.value?.seq"
        :is-loading="history.isLoading.value"
        :has-failed="history.hasFailed.value"
        :sent-image-url="
          (digest: string) => mockupSentImageUrl(baseURL, name, digest)
        "
        :drawing="session.drawing.value"
        @preview="history.preview"
        @restore="history.confirming.value = $event"
        @delete="history.confirmingDelete.value = $event"
        @close="history.close"
      />
      <MockupCommentsPanel
        v-if="
          mode === 'pages' && comments.isOpen.value && !database.isOpen.value
        "
        :comments="comments"
      />
      <MockupHealthPanel
        v-if="health.isOpen.value"
        side="right"
        :health="health"
      />
    </div>
    <MockupDrawer
      v-if="canEdit || isTableInspected"
      side="right"
      :layout="panels.layouts.right"
      :label="t('dms.mockup.inspector')"
      :open-label="t('dms.mockup.inspector_open')"
      :close-label="t('dms.mockup.inspector_close')"
      icon="i-ph-sliders-horizontal"
      :short-label="rail"
      shortcut="right_panel"
      :resize-label="t('dms.mockup.panel_resize')"
    >
      <MockupDatabaseTableInspector
        v-if="isTableInspected"
        :key="selectedTable?.name"
        :table="selectedTable"
        :rows="database.entity.value?.rows ?? []"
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
        :page-states="pageStates"
        :page-state="pageState?.name"
        @edit="editing.edit"
        @ask-ai="handOff"
        @replace="(pointer) => (replacing = pointer)"
        @convert="(pointer) => (converting = pointer)"
        @sketch-state="
          (pointer, state) =>
            currentPage && sketchStates.pick(currentPage.id, pointer, state)
        "
        @page-state="pickState"
      />
    </MockupDrawer>
    <MockupConvertModal
      v-if="spec"
      v-model:pointer="converting"
      :editor="editor"
      @converted="
        (pointer, node) => editing.edit({ kind: 'replaceNode', pointer, node })
      "
    />
  </div>
</template>
