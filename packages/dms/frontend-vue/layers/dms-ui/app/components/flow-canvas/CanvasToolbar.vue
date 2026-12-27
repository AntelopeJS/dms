<script setup lang="ts">
import { computed, useSlots } from "vue";
import { zoomPercent, type CanvasZoomControls } from "./canvasCamera";
import type { CanvasToolName } from "./useCanvasTool";
import { useCanvasKeyLabels } from "./useCanvasKeyLabels";

/**
 * The toolbar every canvas shares, a pill the owner places over the canvas's
 * bottom centre: the Select and Hand tools, undo and redo when the owner
 * gives it a history, the view's own controls in the default slot, the zoom
 * out, its level, which resets to 100%, and in, and fit. The tooltips carry
 * the keys of the shortcuts the canvas's input handler reads. The Hand shows
 * as chosen while Space is held. The toolbar is not the canvas: it is marked
 * so a wheel, a drag or a pinch over it moves nothing.
 */
const props = withDefaults(
  defineProps<{
    /** What the zoom buttons read and drive. */
    camera: CanvasZoomControls;
    /** Whether the Hand is on: chosen, or Space held. */
    isHand: boolean;
    /** Whether there is something to undo; undo and redo show only when this or `canRedo` is given. */
    canUndo?: boolean;
    /** Whether there is something to redo. */
    canRedo?: boolean;
    /** What the fit button is named; fits the view by default. */
    fitLabel?: string;
  }>(),
  { canUndo: undefined, canRedo: undefined, fitLabel: undefined },
);
/** The chosen tool, undefined while a tool of the slot, such as Comment, is armed. */
const tool = defineModel<CanvasToolName | undefined>("tool", {
  required: true,
});
const emit = defineEmits<{
  undo: [];
  redo: [];
}>();

const { t } = useI18n();
const { keysOf } = useCanvasKeyLabels();
const slots = useSlots();

const percent = computed(() => zoomPercent(props.camera.zoom.value));
const isPointer = computed(() => !props.isHand && tool.value === "pointer");
const hasHistory = computed(
  () => props.canUndo !== undefined || props.canRedo !== undefined,
);
const fitText = computed(() => props.fitLabel ?? t("dms.flow_canvas.fit"));
</script>

<template>
  <div
    class="dms-canvas-toolbar border-default bg-default border-thin flex max-w-full flex-wrap items-center justify-center gap-1 rounded-3xl px-2 py-1.5 shadow-lg"
    role="toolbar"
    :aria-label="t('dms.flow_canvas.toolbar')"
    data-dms-canvas-toolbar
    data-dms-canvas-chrome
  >
    <div class="flex items-center gap-0.5">
      <UTooltip
        :text="t('dms.flow_canvas.tool_pointer')"
        :kbds="keysOf('pointer_tool')"
      >
        <UButton
          size="sm"
          color="neutral"
          :variant="isPointer ? 'soft' : 'ghost'"
          icon="i-ph-cursor"
          class="rounded-pill"
          :aria-label="t('dms.flow_canvas.tool_pointer')"
          :aria-pressed="isPointer"
          data-dms-canvas-tool-pointer
          @click="tool = 'pointer'"
        />
      </UTooltip>
      <UTooltip
        :text="t('dms.flow_canvas.tool_hand')"
        :kbds="keysOf('hand_tool')"
      >
        <UButton
          size="sm"
          color="neutral"
          :variant="isHand ? 'soft' : 'ghost'"
          icon="i-ph-hand"
          class="rounded-pill"
          :aria-label="t('dms.flow_canvas.tool_hand')"
          :aria-pressed="isHand"
          data-dms-canvas-tool-hand
          @click="tool = 'hand'"
        />
      </UTooltip>
    </div>
    <template v-if="hasHistory">
      <div
        class="bg-accented h-5 w-px"
        role="separator"
        aria-orientation="vertical"
      />
      <div class="flex items-center gap-0.5">
        <UTooltip :text="t('dms.flow_canvas.undo')" :kbds="keysOf('undo')">
          <UButton
            size="sm"
            color="neutral"
            variant="ghost"
            icon="i-ph-arrow-counter-clockwise"
            class="rounded-pill"
            :disabled="!canUndo"
            :aria-label="t('dms.flow_canvas.undo')"
            data-dms-canvas-undo
            @click="emit('undo')"
          />
        </UTooltip>
        <UTooltip :text="t('dms.flow_canvas.redo')" :kbds="keysOf('redo')">
          <UButton
            size="sm"
            color="neutral"
            variant="ghost"
            icon="i-ph-arrow-clockwise"
            class="rounded-pill"
            :disabled="!canRedo"
            :aria-label="t('dms.flow_canvas.redo')"
            data-dms-canvas-redo
            @click="emit('redo')"
          />
        </UTooltip>
      </div>
    </template>
    <template v-if="slots.default">
      <div
        class="bg-accented h-5 w-px"
        role="separator"
        aria-orientation="vertical"
      />
      <slot />
    </template>
    <div
      class="bg-accented h-5 w-px"
      role="separator"
      aria-orientation="vertical"
    />
    <div
      class="flex items-center gap-0.5"
      role="group"
      :aria-label="t('dms.flow_canvas.zoom')"
      data-dms-canvas-zoom
    >
      <UTooltip :text="t('dms.flow_canvas.zoom_out')">
        <UButton
          size="sm"
          color="neutral"
          variant="ghost"
          icon="i-ph-minus"
          class="rounded-pill"
          :aria-label="t('dms.flow_canvas.zoom_out')"
          data-dms-canvas-zoom-out
          @click="camera.step(-1)"
        />
      </UTooltip>
      <UTooltip
        :text="t('dms.flow_canvas.zoom_reset')"
        :kbds="keysOf('reset_zoom')"
      >
        <UButton
          size="sm"
          color="neutral"
          variant="ghost"
          class="dms-canvas-toolbar__level rounded-pill w-14 justify-center text-xs tabular-nums"
          :aria-label="t('dms.flow_canvas.zoom_reset')"
          data-dms-canvas-zoom-level
          @click="camera.reset()"
        >
          {{ percent }}%
        </UButton>
      </UTooltip>
      <UTooltip :text="t('dms.flow_canvas.zoom_in')">
        <UButton
          size="sm"
          color="neutral"
          variant="ghost"
          icon="i-ph-plus"
          class="rounded-pill"
          :aria-label="t('dms.flow_canvas.zoom_in')"
          data-dms-canvas-zoom-in
          @click="camera.step(1)"
        />
      </UTooltip>
    </div>
    <div
      class="bg-accented h-5 w-px"
      role="separator"
      aria-orientation="vertical"
    />
    <UTooltip :text="fitText" :kbds="keysOf('fit_all')">
      <UButton
        size="sm"
        color="neutral"
        variant="ghost"
        icon="i-ph-arrows-out"
        class="rounded-pill"
        :aria-label="fitText"
        data-dms-canvas-fit
        @click="camera.fit()"
      />
    </UTooltip>
  </div>
</template>

<style>
@import "./canvasChrome.css";

/* Under 30rem of canvas the zoom level, whose Shift+0 key still resets the zoom, makes room for the rest. */
@container dms-canvas (max-width: 29.99rem) {
  .dms-canvas-toolbar__level {
    display: none;
  }
}
</style>
