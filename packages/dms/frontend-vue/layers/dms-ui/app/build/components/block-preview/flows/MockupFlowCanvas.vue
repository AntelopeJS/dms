<script setup lang="ts">
import { computed, useId, useTemplateRef } from "vue";
import type { CanvasTool } from "../../../../components/flow-canvas/useCanvasTool";
import type { MockupFlows } from "../../../composables/block-preview/useMockupFlows";
import type { MockupOverview } from "../../../composables/block-preview/useMockupOverview";
import type { MockupPins } from "../../../composables/block-preview/useMockupPins";
import type { PreviewTheme } from "../../../utils/blockPreview";
import { rectStyle } from "../../../utils/blockPreviewRects";
import { linkHead } from "../../../utils/canvasLinks";
import type { MockupPageState } from "../../../utils/mockup";
import { shownCapture } from "../../../utils/mockupCaptures";
import {
  flowArrowPath,
  flowTextScale,
  type FlowFrame,
} from "../../../utils/mockupFlowLayout";
import { stepPictureId, type MockupFlow } from "../../../utils/mockupFlows";
import { mockupPageIcon } from "../../../utils/mockupFrame";
import MockupCanvas from "../MockupCanvas.vue";
import MockupLinkHeads from "../MockupLinkHeads.vue";
import MockupOverviewMinimap from "../MockupOverviewMinimap.vue";
import MockupPinLayer from "../MockupPinLayer.vue";
import MockupSelectionPill from "../MockupSelectionPill.vue";
import MockupFlowCard from "./MockupFlowCard.vue";
import MockupFlowStep from "./MockupFlowStep.vue";

/**
 * The canvas of the flow shown: its main steps side by side with an arrow
 * between each, each branch on a row below with a dashed arrow down from the
 * step it leaves, the flow's card over the top left corner and the minimap. Each step draws the picture of its page in its state, the
 * Overview's own, with the comments pinned on that page in that state. A
 * picked step's pill opens its page in the editor or shows it on the diagram.
 */
const props = defineProps<{
  flows: MockupFlows;
  flow: MockupFlow;
  overview: MockupOverview;
  pins: MockupPins;
  pages: readonly MockupPageState[];
  scheme: PreviewTheme;
  tool: CanvasTool;
  isOpen: boolean;
  /** Whether the Comments panel floats over the top right corner. */
  hasPanel: boolean;
  /** Whether the tray of comments without a block takes the top left corner: the flow's card sits beside it. */
  hasTray: boolean;
}>();
const emit = defineEmits<{
  open: [page: string, state?: string];
  diagram: [page: string];
  review: [];
}>();

const { t } = useI18n();
const canvas = useTemplateRef<InstanceType<typeof MockupCanvas>>("canvas");
const headsId = useId();
const pageById = computed(
  () => new Map(props.pages.map((page) => [page.id, page])),
);

/** The attributes tests and journeys find the canvas's world and its pan overlay by. */
const FLOW_MARKS = {
  world: "data-dms-mockup-flows-world",
  pan: "data-dms-mockup-flows-pan",
};

const zoomProperties = (zoom: number) => ({
  "--dms-flow-scale": String(flowTextScale(zoom)),
});

function pictureOf(frame: FlowFrame) {
  const id = stepPictureId(frame.step);
  return shownCapture(
    props.overview.captures.value,
    id,
    props.scheme,
    props.overview.captureKeys.value.get(id),
  );
}

/** Whether the picture of the step was drawn before a change, until it is drawn again. */
function isStale(frame: FlowFrame): boolean {
  const id = stepPictureId(frame.step);
  const key = props.overview.captureKeys.value.get(id);
  const picture = pictureOf(frame);
  return key !== undefined && picture !== undefined && picture.key !== key;
}

const picked = computed(() => props.flows.pickedFrame.value);
/** The step of the pin being written or of the open card: it comes to the front, so the card shows over the step beside it. */
const raised = computed(
  () => props.pins.draft.value?.page ?? props.pins.openPin.value?.page,
);
const pickedPage = computed(() =>
  picked.value ? pageById.value.get(picked.value.step.page) : undefined,
);

function onPointerDown(event: PointerEvent): void {
  if (event.target === canvas.value?.viewport) {
    canvas.value.focus();
    props.flows.pick(undefined);
  }
}

function iconOf(frame: FlowFrame): string | undefined {
  const page = pageById.value.get(frame.step.page);
  return page && mockupPageIcon(page);
}

/** Opens the page of a step in the editor, in the step's state while the page has it; nothing for a page that is gone. */
function openStep(frame: FlowFrame | undefined): void {
  const step = frame?.step;
  if (!step || step.missing === "page") return;
  emit("open", step.page, step.missing ? undefined : step.state);
}
</script>

<template>
  <MockupCanvas
    ref="canvas"
    :camera="flows"
    :tool="tool"
    :label="t('dms.mockup.flows.canvas', { flow: flow.title })"
    :is-open="isOpen"
    :zoom-properties="zoomProperties"
    :marks="FLOW_MARKS"
    data-dms-mockup-flows-canvas
    @pointerdown="onPointerDown"
  >
    <svg
      class="pointer-events-none absolute top-0 left-0 overflow-visible"
      width="1"
      height="1"
      aria-hidden="true"
    >
      <MockupLinkHeads :id="headsId" />
      <path
        v-for="arrow in flows.arrows.value"
        :key="arrow.id"
        :d="flowArrowPath(arrow.points)"
        class="dms-mockup-link"
        :class="{ 'dms-flow-branch': arrow.isBranch }"
        :data-state="arrow.isBranch ? 'lit' : 'rest'"
        :marker-end="linkHead(headsId, arrow.isBranch ? 'lit' : 'rest')"
        :data-dms-mockup-flow-arrow="arrow.id"
      />
    </svg>
    <MockupFlowStep
      v-for="frame in flows.frames.value"
      :key="`${flow.id}:${frame.id}`"
      :style="rectStyle(frame.rect)"
      :frame="frame"
      :page="pageById.get(frame.step.page)"
      :icon="iconOf(frame)"
      :capture="pictureOf(frame)"
      :is-stale="isStale(frame)"
      :is-picked="picked?.id === frame.id"
      @pick="flows.pick(frame)"
      @open="openStep(frame)"
    />
    <div
      v-for="frame in flows.frames.value"
      :key="`pins:${flow.id}:${frame.id}`"
      class="pointer-events-none absolute"
      :class="{ 'z-10': raised === frame.id }"
      :style="rectStyle(frame.rect)"
      :data-dms-mockup-flow-pins="frame.id"
    >
      <MockupPinLayer v-if="isOpen" :pins="pins" :page="frame.id" />
    </div>
    <template #screen>
      <div
        class="pointer-events-none absolute inset-x-0 top-0 z-40 flex"
        :class="{
          'pe-91': props.hasPanel,
          'flex-col': props.hasTray && props.hasPanel,
        }"
      >
        <MockupFlowCard
          class="pointer-events-auto my-3 me-3 min-w-0"
          :class="props.hasTray ? 'ms-70' : 'ms-3'"
          :flow="flow"
          @review="emit('review')"
        />
        <div
          class="relative flex-1"
          :class="{ 'ms-70': props.hasTray && props.hasPanel }"
        >
          <MockupSelectionPill
            v-if="picked"
            tab="flows"
            :title="pickedPage?.title ?? picked.step.page"
            :icon="pickedPage && mockupPageIcon(pickedPage)"
            :is-isolated="false"
            :has-action="picked.step.missing !== 'page'"
            :can-isolate="false"
            @action="openStep(picked)"
          >
            <UButton
              v-if="picked.step.missing !== 'page'"
              size="xs"
              color="neutral"
              variant="ghost"
              icon="i-ph-graph"
              class="rounded-pill"
              data-dms-mockup-flow-diagram
              @click="emit('diagram', picked.step.page)"
            >
              {{ t("dms.mockup.flows.show_in_diagram") }}
            </UButton>
          </MockupSelectionPill>
        </div>
      </div>
      <MockupOverviewMinimap
        v-if="isOpen"
        data-dms-canvas-cover="corner"
        class="absolute right-4 bottom-4 z-50"
        :canvas="flows"
      />
    </template>
  </MockupCanvas>
</template>

<style scoped>
.dms-flow-branch {
  stroke-dasharray: calc(var(--dms-line) * 8) calc(var(--dms-line) * 6);
}
</style>
