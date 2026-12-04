<script setup lang="ts">
import type { MockupWorkbench } from "../../composables/block-preview/useMockupWorkbench";
import { dotGridStyle } from "../../utils/dotGrid";
import { specCategories } from "../../utils/mockupSections";
import MockupCanvasChrome from "./MockupCanvasChrome.vue";
import MockupConvertModal from "./MockupConvertModal.vue";
import MockupEditOverlay from "./MockupEditOverlay.vue";
import MockupEditPanel from "./MockupEditPanel.vue";
import MockupEmptyState from "./MockupEmptyState.vue";
import MockupHistoryPanel from "./MockupHistoryPanel.vue";
import MockupDatabase from "./MockupDatabase.vue";
import MockupInspector from "./MockupInspector.vue";
import MockupOverview from "./MockupOverview.vue";
import MockupPinLayer from "./MockupPinLayer.vue";
import MockupPlacementChip from "./MockupPlacementChip.vue";
import MockupReconnecting from "./MockupReconnecting.vue";
import MockupReplaceModal from "./MockupReplaceModal.vue";
import MockupSectionDeleteModal from "./MockupSectionDeleteModal.vue";
import MockupToolbar from "./MockupToolbar.vue";

const props = defineProps<{ workbench: MockupWorkbench }>();

const { t } = useI18n();
const {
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
  pageIndex,
  isVirtual,
  closePage,
  database,
  editor,
  choice,
  previewSrc,
  handoff,
  runs,
  handOff,
  resolveComments,
  locks,
  editing,
  overview,
  pins,
  isPreviewing,
  toolMode,
  activation,
  canEdit,
  sections,
  shortcuts,
  showsLeft,
  showsInspector,
  gridClass,
  previewVariables,
} = props.workbench;
const {
  elements: { preview, canvas, stage },
  sketchStates,
  pageZoom,
  frameWidth,
  scale,
  previewStyle,
  boxStyle,
  stageStyle,
  onCanvasClick,
} = props.workbench.frame;
</script>

<template>
  <div class="grid min-h-0 flex-1" :class="gridClass">
    <MockupEditPanel
      v-if="showsLeft && spec"
      :blocks="catalog.blocks.value"
      :has-catalog-failed="catalog.hasFailed.value"
      :rows="editing.rows.value"
      :selection="editing.selection.value"
      :pages="spec.pages"
      :categories="specCategories(spec)"
      :current-page="viewedPage?.id"
      @arm="editing.armPlacing"
      @drag-start="(type) => (editing.drag.value = { kind: 'add', type })"
      @drag-end="editing.drag.value = undefined"
      @select="(pointer) => (editing.selection.value = pointer)"
      @open="(id) => (requestedPage = id)"
      @edit="editing.edit"
      @section="sections.write"
    />
    <div class="relative min-h-0 min-w-0">
      <main
        v-show="!isOverview || !pages.length"
        ref="canvas"
        tabindex="-1"
        class="bg-muted absolute inset-0 overflow-x-hidden overflow-y-auto overscroll-x-none bg-local px-6 pt-6 pb-24 outline-none"
        :style="dotGridStyle()"
        data-dms-mockup-canvas
        @click="onCanvasClick"
      >
        <MockupEmptyState v-if="!pages.length" :is-writing="!!state" />
        <div v-show="pages.length" class="mx-auto" :style="boxStyle">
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
              :key="previewSrc"
              class="bg-default ring-default relative block rounded-md ring-1"
              :class="
                activation.isFrameShown.value
                  ? [
                      'opacity-100 transition-opacity duration-150 motion-reduce:transition-none',
                      !activation.isFrameInteractive.value &&
                        'pointer-events-none',
                    ]
                  : 'pointer-events-none opacity-0'
              "
              :src="activation.isBooted.value ? previewSrc : undefined"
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
              v-if="currentPage && !isVirtual && !isOverview"
              :pins="pins"
              :page="currentPage.id"
              :scale="scale"
            />
          </div>
        </div>
      </main>
      <MockupOverview
        v-if="pages.length"
        v-show="isOverview"
        class="absolute inset-0"
        :overview="overview"
        :pins="pins"
        :pages="pages"
        :categories="categories"
        :modules="modules"
        :settings="settings"
        :navigation-title="title"
        :data-mode="choice"
        :variables="previewVariables"
        @open="openPage"
      />
      <MockupToolbar
        v-if="pages.length && !database.isOpen.value"
        v-model:placing="pins.isPlacing.value"
        class="absolute bottom-4 left-1/2 z-40 -translate-x-1/2"
        :can-undo="editor.canUndo.value && canEdit"
        :can-redo="editor.canRedo.value && canEdit"
        :is-overview="isOverview"
        :overview="overview"
        :page="pageZoom"
        :page-scale="() => scale"
        @undo="shortcuts.undo"
        @redo="shortcuts.redo"
      />
      <MockupDatabase
        v-if="database.isOpen.value"
        class="absolute inset-0 z-40"
        :database="database"
      />
      <MockupReconnecting v-if="state && !isConnected" />
      <MockupCanvasChrome
        v-if="!database.isOpen.value"
        :has-open-page="!isOverview && pages.length > 0"
        :is-locked="isReadOnly"
        :pins="pins"
        :mode="toolMode"
        :is-unclaimed="handoff.isUnclaimed.value"
        :is-resolving="runs.isRunning('resolve-comments')"
        @close="closePage"
        @resolve="resolveComments"
      />
    </div>
    <MockupHistoryPanel
      v-if="history.isOpen.value"
      :versions="history.versions.value"
      :previewing="history.previewing.value?.seq"
      :is-loading="history.isLoading.value"
      :has-failed="history.hasFailed.value"
      @preview="history.preview"
      @current="history.backToCurrent"
      @close="history.close"
    />
    <MockupInspector
      v-else-if="showsInspector && spec"
      :spec="spec"
      :page="pageIndex"
      :selection="editing.selection.value"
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
    <MockupPlacementChip
      v-if="editing.placing.value"
      :name="editing.placing.value.name"
    />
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
