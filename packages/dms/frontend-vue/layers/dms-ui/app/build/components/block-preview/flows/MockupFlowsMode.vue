<script setup lang="ts">
import { computed } from "vue";
import type { MockupWorkbench } from "../../../composables/block-preview/useMockupWorkbench";
import MockupCanvasChrome from "../MockupCanvasChrome.vue";
import MockupCanvasTools from "../MockupCanvasTools.vue";
import MockupCommentsPanel from "../MockupCommentsPanel.vue";
import MockupOverviewSpaces from "../MockupOverviewSpaces.vue";
import MockupPictureFrames from "../MockupPictureFrames.vue";
import MockupFlowCanvas from "./MockupFlowCanvas.vue";
import MockupFlowList from "./MockupFlowList.vue";

/**
 * The Flows tab: what each role does, step by step. The flows of the space
 * shown are listed by role and chapter beside the canvas of the one shown,
 * and the Space control over it chooses the space.
 * Without a flow, the tab says what flows are and offers Create the flows,
 * which asks the AI for them. The pictures its steps lack are drawn while it
 * shows. Comments are pinned on its steps as on the diagram, and the Comments
 * panel floats over it.
 */
const props = defineProps<{ workbench: MockupWorkbench }>();

const { t } = useI18n();
const {
  mode,
  flows,
  overview,
  pages,
  categories,
  modules,
  settings,
  spaces,
  space,
  title,
  name,
  tenant,
  sidebars,
  previewVariables,
  canvasScheme,
  viewerTool,
  openPage,
  completeFlows,
  reviewFlow,
  pins,
  comments,
  isReadOnly,
  toolMode,
  handoff,
  runs,
  resolveComments,
  copy,
} = props.workbench;

const isOpen = computed(() => mode.value === "flows");
const flow = computed(() => flows.flow.value);

function review(): void {
  const shown = flow.value;
  if (!shown) return;
  reviewFlow(
    shown,
    flows.all.value.findIndex(({ id }) => id === shown.id),
  );
}
</script>

<template>
  <div class="flex min-h-0 flex-1" data-dms-mockup-flows>
    <MockupFlowList
      v-if="flows.all.value.length > 0"
      :groups="flows.groups.value"
      :shown="flow?.id"
      @show="(id) => flows.open(id)"
      @complete="completeFlows"
    />
    <div class="dms-canvas-container bg-muted relative min-h-0 min-w-0 flex-1">
      <MockupFlowCanvas
        v-if="flow"
        class="absolute inset-0"
        :flows="flows"
        :flow="flow"
        :overview="overview"
        :pins="pins"
        :pages="pages"
        :scheme="canvasScheme"
        :tool="viewerTool"
        :is-open="isOpen"
        :has-panel="comments.isOpen.value"
        :has-tray="!isReadOnly && pins.tray.value.length > 0"
        @open="(page, state) => openPage(page, undefined, state)"
        @diagram="flows.showInDiagram"
        @review="review"
      />
      <div
        v-else
        class="absolute inset-0 grid place-items-center p-6"
        data-dms-mockup-flows-empty
      >
        <div class="flex max-w-sm flex-col items-center gap-2 text-center">
          <UIcon name="i-ph-path" class="text-muted size-8" />
          <h2 class="text-highlighted font-semibold">
            {{
              flows.all.value.length > 0
                ? t("dms.mockup.flows.empty_space_title")
                : t("dms.mockup.flows.empty_title")
            }}
          </h2>
          <p class="text-muted text-sm">
            {{
              flows.all.value.length > 0
                ? t("dms.mockup.flows.empty_space_text")
                : t("dms.mockup.flows.empty_text")
            }}
          </p>
          <UButton
            v-if="flows.all.value.length === 0"
            class="mt-2"
            color="neutral"
            variant="outline"
            icon="i-ph-magic-wand"
            data-dms-mockup-flows-complete
            @click="completeFlows"
          >
            {{ t("dms.mockup.flows.create") }}
          </UButton>
        </div>
      </div>
      <MockupOverviewSpaces
        v-if="isOpen && spaces.length > 1"
        v-model:space="space"
        class="absolute top-3 right-4 z-40"
        :spaces="spaces"
      />
      <MockupCanvasChrome
        v-if="flow"
        :is-locked="isReadOnly"
        :pins="pins"
        is-tray-cover
        :mode="toolMode"
        :is-unclaimed="handoff.isUnclaimed.value"
        :is-resolving="runs.isRunning('resolve-comments')"
        @resolve="resolveComments"
        @copy-prompt="copy('resolve-comments')"
      />
      <MockupCanvasTools v-if="flow" :workbench="workbench" view="flows" />
      <MockupCommentsPanel
        v-if="isOpen && comments.isOpen.value"
        :comments="comments"
      />
    </div>
    <MockupPictureFrames
      v-if="isOpen"
      :overview="overview"
      :is-moving="flows.isMoving"
      :pictures="flows.pictures.value"
      :pages="pages"
      :categories="categories"
      :modules="modules"
      :settings="settings"
      :navigation-title="title"
      :name="name"
      :tenant="tenant"
      :sidebars="sidebars"
      :variables="previewVariables"
    />
  </div>
</template>
