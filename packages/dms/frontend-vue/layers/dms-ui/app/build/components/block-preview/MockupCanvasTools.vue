<script setup lang="ts">
import { computed } from "vue";
import type { CanvasToolName } from "../../../components/flow-canvas/useCanvasTool";
import { overviewCamera } from "../../composables/block-preview/mockupCanvasCameras";
import type { MockupWorkbench } from "../../composables/block-preview/useMockupWorkbench";
import type { MockupShortcutId } from "../../utils/mockupShortcuts";
import DesignThemeChip from "./design-system/DesignThemeChip.vue";
import MockupShortcutTip from "./MockupShortcutTip.vue";

interface CanvasTool {
  id: string;
  icon: string;
  label: string;
  shortcut?: MockupShortcutId;
  isPressed?: boolean;
  isDisabled?: boolean;
  /** The attribute tests and the e2e journeys find the tool by. */
  marker: Record<string, string>;
  run: () => void;
}

/**
 * The canvas's tools, in a toolbar floating at the bottom of the canvas it
 * belongs to. In Pages it is the shared canvas toolbar: the Select and Hand
 * tools, undo and redo, then the view's own controls, the comment tool, light
 * or dark for the canvas alone (Shift+D) and the design system chip, then the
 * zoom out, its level, which resets to 100%, and in, and fit, of the
 * Overview's camera while it shows and of the page's zoom otherwise. Select,
 * Hand and Comment are one exclusive set: choosing Select or Hand disarms
 * Comment, and the Hand shows as chosen while Space is held. The toolbar sits
 * beside the canvases, not in them, so it holds the browser's page zoom
 * itself: a pinch over it zooms nothing. In the other modes, which have no
 * camera, it holds the mode's undo and redo and the canvas scheme. The
 * page's width is in the top bar's menu. It shows in Preview too, where the
 * comment tool still drops a pin, and hides in Pages over the empty state and
 * while the DB explorer covers the canvas.
 */
const props = defineProps<{ workbench: MockupWorkbench }>();
const { t } = useI18n();
const {
  mode,
  canvasScheme,
  design,
  editor,
  canEdit,
  shortcuts,
  isOverview,
  database,
  overview,
  isEmpty,
  viewerTool,
} = props.workbench;
const { isPlacing } = props.workbench.pins;
const { pageCamera } = props.workbench.frame;

const isPages = computed(() => mode.value === "pages");
const isShown = computed(
  () => !isPages.value || (!isEmpty.value && !database.isOpen.value),
);

const canUndo = computed(() =>
  isPages.value
    ? editor.canUndo.value && canEdit.value
    : design.canUndo.value,
);
const canRedo = computed(() =>
  isPages.value
    ? editor.canRedo.value && canEdit.value
    : design.canRedo.value,
);

function historyTools(): CanvasTool[] {
  return [
    {
      id: "undo",
      icon: "i-ph-arrow-counter-clockwise",
      label: t("dms.mockup.undo"),
      shortcut: "undo",
      isDisabled: !canUndo.value,
      marker: { "data-dms-mockup-undo": "" },
      run: shortcuts.undo,
    },
    {
      id: "redo",
      icon: "i-ph-arrow-clockwise",
      label: t("dms.mockup.redo"),
      shortcut: "redo",
      isDisabled: !canRedo.value,
      marker: { "data-dms-mockup-redo": "" },
      run: shortcuts.redo,
    },
  ];
}

function commentTool(): CanvasTool {
  return {
    id: "comment",
    icon: "i-ph-chat-circle-dots",
    label: t("dms.mockup.comment_hint"),
    shortcut: "comment",
    isPressed: isPlacing.value,
    marker: { "data-dms-mockup-comment": "" },
    run: () => (isPlacing.value = !isPlacing.value),
  };
}

function schemeTool(): CanvasTool {
  const isDark = canvasScheme.value === "dark";
  return {
    id: "scheme",
    icon: isDark ? "i-ph-moon" : "i-ph-sun",
    label: t(
      isDark ? "dms.mockup.canvas_to_light" : "dms.mockup.canvas_to_dark",
    ),
    shortcut: "canvas_scheme",
    isPressed: isDark,
    marker: { "data-dms-canvas-scheme": canvasScheme.value },
    run: () => (canvasScheme.value = isDark ? "light" : "dark"),
  };
}

/** The tools beside the history in the mode's own bar, and the ones the shared toolbar's slot holds on a page. */
const groups = computed(() => [historyTools(), [schemeTool()]]);
const slotGroups = computed(() => [[commentTool()], [schemeTool()]]);

const overviewControls = overviewCamera(overview);
const camera = computed(() =>
  isOverview.value ? overviewControls : pageCamera,
);
const fitLabel = computed(() =>
  t(isOverview.value ? "dms.mockup.overview_fit" : "dms.mockup.page_fit"),
);

/** The toolbar reports no tool while Comment is armed, and the viewer's `choose` disarms Comment. */
function choose(next: CanvasToolName | undefined): void {
  if (next !== undefined) viewerTool.choose(next);
}
</script>

<template>
  <div
    v-if="isShown"
    class="pointer-events-none absolute inset-x-4 bottom-4 z-40 flex justify-center"
    data-dms-canvas-tools
  >
    <DmsCanvasToolbar
      v-if="isPages"
      class="pointer-events-auto"
      :camera="camera"
      :tool="isPlacing ? undefined : viewerTool.tool.value"
      :is-hand="viewerTool.isHand.value"
      :can-undo="canUndo"
      :can-redo="canRedo"
      :fit-label="fitLabel"
      :data-dms-mockup-zoom-scope="isOverview ? 'overview' : 'page'"
      data-dms-mockup-viewer-toolbar
      data-dms-canvas-cover
      @update:tool="choose"
      @undo="shortcuts.undo"
      @redo="shortcuts.redo"
      @wheel.prevent
      @gesturestart.prevent
      @gesturechange.prevent
    >
      <template v-for="(group, index) in slotGroups" :key="index">
        <span
          v-if="index > 0"
          class="bg-accented h-5 w-px shrink-0"
          role="separator"
          aria-orientation="vertical"
        />
        <MockupShortcutTip
          v-for="tool in group"
          :key="tool.id"
          :label="tool.label"
          :shortcut="tool.shortcut"
        >
          <UButton
            size="sm"
            color="neutral"
            :variant="tool.isPressed ? 'soft' : 'ghost'"
            :icon="tool.icon"
            :aria-label="tool.label"
            :aria-pressed="tool.isPressed"
            v-bind="tool.marker"
            @click="tool.run"
          />
        </MockupShortcutTip>
      </template>
      <DesignThemeChip
        :design="design"
        :scheme="canvasScheme"
        @open="mode = 'design'"
        @scheme="canvasScheme = $event"
        @start="workbench.designStart.open"
        @logo="workbench.designFromLogo"
      />
    </DmsCanvasToolbar>
    <div
      v-else
      class="border-default bg-default pointer-events-auto flex items-center gap-1 rounded-xl border p-1 shadow-lg"
      role="toolbar"
      :aria-label="t('dms.mockup.canvas_tools')"
      data-dms-canvas-toolbar
      data-dms-mockup-viewer-toolbar
      data-dms-canvas-cover
    >
      <template v-for="(group, index) in groups" :key="index">
        <span
          v-if="index > 0"
          class="mx-0.5 h-5 w-px shrink-0 bg-(--ui-border)"
          aria-hidden="true"
        />
        <MockupShortcutTip
          v-for="tool in group"
          :key="tool.id"
          :label="tool.label"
          :shortcut="tool.shortcut"
        >
          <UButton
            size="md"
            color="neutral"
            :variant="tool.isPressed ? 'soft' : 'ghost'"
            :icon="tool.icon"
            :disabled="tool.isDisabled"
            :aria-label="tool.label"
            :aria-pressed="tool.isPressed"
            class="size-8 justify-center"
            v-bind="tool.marker"
            @click="tool.run"
          />
        </MockupShortcutTip>
      </template>
    </div>
  </div>
</template>
