<script setup lang="ts">
import { computed } from "vue";
import type { CanvasToolName } from "../../../components/flow-canvas/useCanvasTool";
import { sharedCamera } from "../../composables/block-preview/mockupCanvasCameras";
import type { MockupWorkbench } from "../../composables/block-preview/useMockupWorkbench";
import type { MockupMode } from "../../utils/mockupModes";
import type { MockupShortcutId } from "../../utils/mockupShortcuts";
import CanvasToolbarSeparator from "../flow-canvas/CanvasToolbarSeparator.vue";
import DesignThemeChip from "./design-system/DesignThemeChip.vue";
import MockupShortcutTip from "./MockupShortcutTip.vue";

interface CanvasTool {
  id: string;
  icon: string;
  label: string;
  shortcut?: MockupShortcutId;
  isPressed?: boolean;
  /** The attribute tests and the e2e journeys find the tool by. */
  marker: Record<string, string>;
  run: () => void;
  disabledReason?: string;
}

/**
 * The canvas's tools, in the shared canvas toolbar floating at the bottom of
 * the canvas of the tab `view` it belongs to: the Select and Hand tools,
 * undo and redo, then the tab's own controls in the toolbar's slot, then the
 * zoom out, its level, which resets to 100%, and in, and fit, of that tab's
 * camera: the Overview's while it shows and the page's otherwise in Pages,
 * the Design system canvas's, whose fit shows the board and every card, or
 * Focus's own while the Design system's Focus view is open, or the flow's in
 * Flows, which has no undo since it edits nothing. Every tab has light or
 * dark for the canvas alone (Shift+D) and the design system chip, which picks
 * the system the mockup uses; Pages and Flows add the comment tool and the
 * button of the Comments panel before them. Undo and redo walk the spec's history in
 * Pages and the design system's in the other tabs. Select, Hand and Comment
 * are one exclusive set: choosing Select or Hand disarms Comment, and the
 * Hand shows as chosen while Space is held. Over the DB explorer's Diagram
 * view the same toolbar serves it: its tool is the viewer's, its zoom and fit
 * drive the diagram's camera, and its slot holds the canvas scheme button,
 * which recolours the table nodes, and the design system chip. The toolbar sits beside the
 * canvases, not in them, so it holds the browser's page zoom itself: a pinch
 * over it zooms nothing. The page's width is in the top bar's menu. It shows
 * in Preview too, where the comment tool still drops a pin, and hides in
 * Pages over the empty state and over the DB explorer's Data view, and while
 * another tab shows.
 */
const props = defineProps<{
  workbench: MockupWorkbench;
  /** The tab whose canvas the toolbar floats over. */
  view: MockupMode;
}>();
const { t } = useI18n();
const {
  mode,
  canvasScheme,
  fixedScheme,
  design,
  designSystems,
  editor,
  canEdit,
  shortcuts,
  isOverview,
  database,
  overview,
  components,
  isEmpty,
  viewerTool,
  flows,
  comments,
} = props.workbench;
const { isPlacing } = props.workbench.pins;
const { pageCamera } = props.workbench.frame;

const isPages = computed(() => props.view === "pages");
const isDatabase = computed(() => isPages.value && database.isOpen.value);
const isShown = computed(
  () =>
    mode.value === props.view &&
    (!isPages.value ||
      (!isEmpty.value &&
        (!database.isOpen.value || database.camera.value !== undefined))),
);

const isFlows = computed(() => props.view === "flows");
/** The Diagram, a page and Flows take comments; the DB explorer does not. */
const hasComments = computed(
  () => (isPages.value && !isDatabase.value) || isFlows.value,
);
const canUndo = computed(() => {
  if (isFlows.value) return false;
  return isPages.value
    ? editor.canUndo.value && canEdit.value
    : design.canUndo.value;
});
const canRedo = computed(() => {
  if (isFlows.value) return false;
  return isPages.value
    ? editor.canRedo.value && canEdit.value
    : design.canRedo.value;
});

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

function commentsTool(): CanvasTool {
  return {
    id: "comments",
    icon: "i-ph-list-bullets",
    label: t("dms.mockup.comments.title"),
    isPressed: comments.isOpen.value,
    marker: { "data-dms-mockup-comments-toggle": "" },
    run: comments.toggle,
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
    disabledReason:
      fixedScheme.value === undefined
        ? undefined
        : t(`dms.mockup.canvas_fixed_${fixedScheme.value}`),
  };
}

/** The tools the shared toolbar's slot holds, in groups. */
const slotGroups = computed(() =>
  hasComments.value
    ? [[commentTool(), commentsTool()], [schemeTool()]]
    : [[schemeTool()]],
);

const overviewControls = sharedCamera(overview);
const designControls = sharedCamera(components);
const focusControls = sharedCamera(components.focusCamera);
const flowsControls = sharedCamera(flows);

/** What the toolbar's zoom drives, what its fit is called and what scopes it, of the tab. */
const zoom = computed(() => {
  switch (props.view) {
    case "design":
      return components.focusNode.value === undefined
        ? {
            camera: designControls,
            fit: t("dms.mockup.design_fit"),
            scope: "design",
          }
        : {
            camera: focusControls,
            fit: t("dms.mockup.components_focus_fit"),
            scope: "components-focus",
          };
    case "flows":
      return {
        camera: flowsControls,
        fit: t("dms.mockup.flows.fit"),
        scope: "flows",
      };
    default:
      if (isDatabase.value && database.camera.value) {
        return {
          camera: database.camera.value,
          fit: t("dms.mockup.database_fit"),
          scope: "database",
        };
      }
      return isOverview.value
        ? {
            camera: overviewControls,
            fit: t("dms.mockup.overview_fit"),
            scope: "overview",
          }
        : { camera: pageCamera, fit: t("dms.mockup.page_fit"), scope: "page" };
  }
});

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
      class="pointer-events-auto"
      :camera="zoom.camera"
      :tool="hasComments && isPlacing ? undefined : viewerTool.tool.value"
      :is-hand="viewerTool.isHand.value"
      :can-undo="canUndo"
      :can-redo="canRedo"
      :fit-label="zoom.fit"
      :data-dms-mockup-zoom-scope="zoom.scope"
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
        <CanvasToolbarSeparator v-if="index > 0" />
        <MockupShortcutTip
          v-for="tool in group"
          :key="tool.id"
          :label="tool.label"
          :shortcut="tool.shortcut"
          :disabled-reason="tool.disabledReason"
        >
          <UButton
            size="sm"
            color="neutral"
            :variant="tool.isPressed ? 'soft' : 'ghost'"
            :icon="tool.icon"
            :aria-label="tool.label"
            :aria-pressed="tool.isPressed"
            :disabled="tool.disabledReason !== undefined"
            v-bind="tool.marker"
            @click="tool.run"
          />
        </MockupShortcutTip>
      </template>
      <DesignThemeChip
        :design="design"
        :systems="designSystems"
        :scheme="canvasScheme"
        :fixed="fixedScheme"
        @open="mode = 'design'"
        @scheme="canvasScheme = $event"
        @logo="workbench.designFromLogo"
      />
    </DmsCanvasToolbar>
  </div>
</template>
