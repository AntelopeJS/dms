<script setup lang="ts">
import { computed } from "vue";
import { useColorMode } from "@vueuse/core";
import type { CanvasZoomControls } from "../../../components/flow-canvas/canvasCamera";
import CanvasToolbar from "../../../components/flow-canvas/CanvasToolbar.vue";
import type { CanvasToolName } from "../../../components/flow-canvas/useCanvasTool";
import { overviewCamera } from "../../composables/block-preview/mockupCanvasCameras";
import type { MockupOverview } from "../../composables/block-preview/useMockupOverview";
import type { MockupViewerTool } from "../../composables/block-preview/useMockupViewerTool";
import { currentSketchScheme } from "../../utils/sketch";
import MockupShortcutTip from "./MockupShortcutTip.vue";

/**
 * The viewer's floating toolbar, centered at the bottom of the canvas, the
 * same in the Overview and on a page: the shared canvas toolbar, whose own
 * part is the Comment tool and the color mode. Its zoom, fit and reset drive
 * the Overview's camera while it shows and the open page's zoom otherwise.
 * It reads the zoom on every change, so a zoom redraws these buttons: the
 * Overview's frames redraw only when the zoom crosses the Open button's
 * threshold, and the CSS custom property `--dms-zoom` keeps their pieces at
 * their screen size. Select, Hand and Comment are one exclusive set: choosing
 * Select or Hand disarms Comment, and the Hand shows as chosen while Space is
 * held. The toolbar sits beside the canvases, not in them, so it holds the
 * browser's page zoom itself: a pinch over it zooms nothing.
 */
const props = defineProps<{
  canUndo: boolean;
  canRedo: boolean;
  /** Whether the Overview shows, whose camera the zoom buttons move; the open page's zoom otherwise. */
  isOverview: boolean;
  overview: MockupOverview;
  /** The open page's zoom. */
  page: CanvasZoomControls;
  /** The tool chosen, which the viewer keeps. */
  tool: MockupViewerTool;
  /** Whether the Hand is on: chosen, or Space held. */
  isHand: boolean;
}>();
const isPlacing = defineModel<boolean>("placing", { required: true });
const emit = defineEmits<{
  undo: [];
  redo: [];
  choose: [tool: MockupViewerTool];
}>();

defineOptions({ inheritAttrs: false });

const { t } = useI18n();
const { store: colorMode } = useColorMode();
const overviewControls = overviewCamera(props.overview);
const camera = computed(() =>
  props.isOverview ? overviewControls : props.page,
);
const fitLabel = computed(() =>
  t(props.isOverview ? "dms.mockup.overview_fit" : "dms.mockup.page_fit"),
);
const isDark = computed(() => currentSketchScheme() === "dark");

/** The toolbar reports no tool while Comment is armed, and the viewer's `choose` disarms Comment. */
function choose(next: CanvasToolName | undefined): void {
  if (next !== undefined) emit("choose", next);
}

/** Switches the dashboard's color mode through the color-mode store Nuxt UI shares, which the dashboard keeps as the user's preference, and which redraws the page in the other theme. */
function toggleTheme(): void {
  colorMode.value = isDark.value ? "light" : "dark";
}
</script>

<template>
  <div
    class="pointer-events-none absolute inset-x-4 bottom-4 z-40 flex justify-center"
  >
    <CanvasToolbar
      v-bind="$attrs"
      class="pointer-events-auto"
      :camera="camera"
      :tool="isPlacing ? undefined : tool"
      :is-hand="isHand"
      :can-undo="canUndo"
      :can-redo="canRedo"
      :fit-label="fitLabel"
      :data-dms-mockup-zoom-scope="isOverview ? 'overview' : 'page'"
      @update:tool="choose"
      @undo="emit('undo')"
      @redo="emit('redo')"
      @wheel.prevent
      @gesturestart.prevent
      @gesturechange.prevent
    >
      <MockupShortcutTip
        :label="t('dms.mockup.comment_hint')"
        shortcut="comment"
      >
        <UButton
          size="sm"
          color="neutral"
          :variant="isPlacing ? 'soft' : 'ghost'"
          icon="i-ph-chat-circle-dots"
          class="rounded-full"
          :aria-label="t('dms.mockup.comment')"
          :aria-pressed="isPlacing"
          data-dms-mockup-comment
          @click="isPlacing = !isPlacing"
        />
      </MockupShortcutTip>
      <div
        class="bg-accented h-5 w-px"
        role="separator"
        aria-orientation="vertical"
      />
      <MockupShortcutTip :label="t('dms.mockup.theme_dark')">
        <UButton
          size="sm"
          color="neutral"
          :variant="isDark ? 'soft' : 'ghost'"
          icon="i-ph-moon"
          class="rounded-full"
          :aria-label="t('dms.mockup.theme_dark')"
          :aria-pressed="isDark"
          data-dms-mockup-theme
          @click="toggleTheme"
        />
      </MockupShortcutTip>
    </CanvasToolbar>
  </div>
</template>
