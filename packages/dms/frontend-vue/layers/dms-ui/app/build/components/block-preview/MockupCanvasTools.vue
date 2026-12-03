<script setup lang="ts">
import { computed } from "vue";
import type { MockupWorkbench } from "../../composables/block-preview/useMockupWorkbench";
import { zoomPercent } from "../../utils/mockupOverview";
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
 * belongs to: undo and redo of the mode's history, then, in Pages, the
 * comment tool, light or dark for the canvas alone (Shift+D), the zoom out,
 * its level and in, and fit, of the Overview's camera while it shows and of
 * the page's zoom otherwise, and the design system chip. The page's width
 * and Real data are in the top bar's menu. It shows in Preview too, where
 * the comment tool still drops a pin, and hides in Pages over the empty state
 * and while the DB explorer covers the canvas.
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
} = props.workbench;
const { isPlacing } = props.workbench.pins;
const { pageZoom, scale } = props.workbench.frame;

const isPages = computed(() => mode.value === "pages");
const isShown = computed(
  () => !isPages.value || (!isEmpty.value && !database.isOpen.value),
);

function historyTools(): CanvasTool[] {
  const canUndo = isPages.value
    ? editor.canUndo.value && canEdit.value
    : design.canUndo.value;
  const canRedo = isPages.value
    ? editor.canRedo.value && canEdit.value
    : design.canRedo.value;
  return [
    {
      id: "undo",
      icon: "i-ph-arrow-counter-clockwise",
      label: t("dms.mockup.undo"),
      shortcut: "undo",
      isDisabled: !canUndo,
      marker: { "data-dms-mockup-undo": "" },
      run: shortcuts.undo,
    },
    {
      id: "redo",
      icon: "i-ph-arrow-clockwise",
      label: t("dms.mockup.redo"),
      shortcut: "redo",
      isDisabled: !canRedo,
      marker: { "data-dms-mockup-redo": "" },
      run: shortcuts.redo,
    },
  ];
}

function commentTools(): CanvasTool[][] {
  if (!isPages.value) return [];
  return [
    [
      {
        id: "comment",
        icon: "i-ph-chat-circle-dots",
        label: t("dms.mockup.comment_hint"),
        shortcut: "comment",
        isPressed: isPlacing.value,
        marker: { "data-dms-mockup-comment": "" },
        run: () => (isPlacing.value = !isPlacing.value),
      },
    ],
  ];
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

const groups = computed(() => [
  historyTools(),
  ...commentTools(),
  [schemeTool()],
]);

const percent = computed(() =>
  zoomPercent(isOverview.value ? overview.camera.value.zoom : scale.value),
);
const fitLabel = computed(() =>
  t(isOverview.value ? "dms.mockup.overview_fit" : "dms.mockup.page_fit"),
);

function step(direction: 1 | -1): void {
  if (isOverview.value) overview.step(direction);
  else pageZoom.step(direction);
}

function fit(): void {
  if (isOverview.value) overview.fitAll();
  else pageZoom.fit();
}
</script>

<template>
  <div
    v-if="isShown"
    class="pointer-events-none absolute inset-x-0 bottom-4 z-40 flex justify-center"
    data-dms-canvas-tools
  >
    <div
      class="border-default bg-default pointer-events-auto flex items-center gap-1 rounded-xl border p-1 shadow-lg"
      role="toolbar"
      :aria-label="t('dms.mockup.canvas_tools')"
      :data-dms-mockup-zoom-scope="
        isPages ? (isOverview ? 'overview' : 'page') : undefined
      "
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
      <template v-if="isPages">
        <span
          class="mx-0.5 h-5 w-px shrink-0 bg-(--ui-border)"
          aria-hidden="true"
        />
        <div
          class="flex items-center gap-0.5"
          role="group"
          :aria-label="t('dms.mockup.overview_zoom')"
          data-dms-mockup-overview-zoom
        >
          <MockupShortcutTip :label="t('dms.mockup.overview_zoom_out')">
            <UButton
              size="md"
              color="neutral"
              variant="ghost"
              icon="i-ph-minus"
              class="size-8 justify-center"
              :aria-label="t('dms.mockup.overview_zoom_out')"
              data-dms-mockup-overview-zoom-out
              @click="step(-1)"
            />
          </MockupShortcutTip>
          <span
            class="text-muted w-11 text-center text-xs tabular-nums"
            data-dms-mockup-overview-zoom-level
          >
            {{ percent }}%
          </span>
          <MockupShortcutTip :label="t('dms.mockup.overview_zoom_in')">
            <UButton
              size="md"
              color="neutral"
              variant="ghost"
              icon="i-ph-plus"
              class="size-8 justify-center"
              :aria-label="t('dms.mockup.overview_zoom_in')"
              data-dms-mockup-overview-zoom-in
              @click="step(1)"
            />
          </MockupShortcutTip>
        </div>
        <MockupShortcutTip :label="fitLabel" shortcut="fit_all">
          <UButton
            size="md"
            color="neutral"
            variant="ghost"
            icon="i-ph-arrows-out"
            class="size-8 justify-center"
            :aria-label="fitLabel"
            data-dms-mockup-overview-fit
            @click="fit"
          />
        </MockupShortcutTip>
      </template>
      <DesignThemeChip
        v-if="isPages"
        :design="design"
        :scheme="canvasScheme"
        @open="mode = 'design'"
        @scheme="canvasScheme = $event"
        @start="workbench.designStart.open"
      />
    </div>
  </div>
</template>
