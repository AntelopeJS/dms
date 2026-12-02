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
import MockupHistoryPanel from "./MockupHistoryPanel.vue";
import MockupInspector from "./MockupInspector.vue";
import MockupOverview from "./MockupOverview.vue";
import MockupPinLayer from "./MockupPinLayer.vue";
import MockupPlacementChip from "./MockupPlacementChip.vue";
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
  issues,
  warnings,
  requestedPage,
  openPage,
  currentPage,
  isOverview,
  pageIndex,
  isVirtual,
  closePage,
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
  rows,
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
      :rows="rows"
      :selection="editing.selection.value"
      :pages="spec.pages"
      :categories="specCategories(spec)"
      :current-page="currentPage?.id"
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
        v-show="!isOverview"
        ref="canvas"
        tabindex="-1"
        class="bg-muted absolute inset-0 overflow-auto bg-local p-6 pe-20 pb-20 outline-none"
        :style="dotGridStyle()"
        data-dms-mockup-canvas
        @click="onCanvasClick"
      >
        <div
          v-if="!pages.length"
          class="flex h-full flex-col items-center justify-center gap-2"
          data-dms-mockup-empty
        >
          <UIcon
            name="i-ph-sparkle"
            class="text-primary size-6 animate-pulse motion-reduce:animate-none"
          />
          <p class="text-muted text-sm">
            {{ state ? t("dms.mockup.writing") : t("dms.mockup.waiting") }}
          </p>
        </div>
        <div v-show="pages.length" class="mx-auto" :style="boxStyle">
          <div ref="stage" class="relative" :style="stageStyle">
            <iframe
              ref="preview"
              :key="previewSrc"
              class="bg-default ring-default block rounded-md ring-1"
              :src="previewSrc"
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
              v-if="currentPage && !isVirtual && !isOverview && !isPreviewing"
              :pins="pins"
              :page="currentPage.id"
              :scale="scale"
            />
          </div>
        </div>
      </main>
      <MockupOverview
        v-if="isOverview"
        class="absolute inset-0"
        :overview="overview"
        :pins="pins"
        :pages="pages"
        :categories="categories"
        :navigation-title="title"
        :data-mode="choice"
        :variables="previewVariables"
        :scheme="canvasScheme"
        @open="openPage"
      />
      <div
        v-if="state && !isConnected"
        class="bg-muted/80 absolute inset-0 z-40 flex items-center justify-center gap-2 backdrop-blur-sm"
        role="status"
        data-dms-mockup-reconnecting
      >
        <UIcon
          name="i-ph-arrows-clockwise"
          class="text-muted size-5 animate-spin motion-reduce:animate-none"
        />
        <p class="text-muted text-sm">{{ t("dms.mockup.disconnected") }}</p>
      </div>
      <MockupCanvasChrome
        :has-open-page="!isOverview && pages.length > 0"
        :is-locked="isReadOnly || isPreviewing"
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
