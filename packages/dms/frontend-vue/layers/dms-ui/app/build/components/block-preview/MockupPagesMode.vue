<script setup lang="ts">
import { computed } from "vue";
import type { MockupWorkbench } from "../../composables/block-preview/useMockupWorkbench";
import { componentSettings } from "../../utils/designComponents";
import { registryVariantOf } from "../../utils/designTuner";
import { dotGridStyle } from "../../utils/dotGrid";
import { specCategories } from "../../utils/mockupSections";
import MockupCanvasChrome from "./MockupCanvasChrome.vue";
import MockupCanvasTools from "./MockupCanvasTools.vue";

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
  isEmpty,
  pageIndex,
  isVirtual,
  closePage,
  database,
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
  sections,
  showsLeft,
  showsInspector,
  gridClass,
  previewVariables,
  canvasScheme,
} = props.workbench;
const {
  elements: { preview, canvas, stage },
  sketchStates,
  frameWidth,
  scale,
  previewStyle,
  boxStyle,
  stageStyle,
  onCanvasClick,
  picked,
} = props.workbench.frame;
const DS = "dms.mockup.design_system";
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
        v-show="!isOverview || isEmpty"
        ref="canvas"
        tabindex="-1"
        class="bg-muted absolute inset-0 overflow-x-hidden overflow-y-auto overscroll-x-none bg-local px-6 pt-6 pb-24 outline-none"
        :style="dotGridStyle()"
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
              :tune="tuneLabel"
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
        v-show="isOverview && !isEmpty"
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
        :scheme="canvasScheme"
        @open="openPage"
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
      <MockupCanvasTools :workbench="workbench" />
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
