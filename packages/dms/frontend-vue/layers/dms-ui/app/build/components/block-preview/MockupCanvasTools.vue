<script setup lang="ts">
import { computed } from "vue";
import type { MockupWorkbench } from "../../composables/block-preview/useMockupWorkbench";
import { MOCKUP_WIDTH_OPTIONS, type MockupWidth } from "../../utils/mockup";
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

const WIDTH_ICONS: Record<MockupWidth, string> = {
  desktop: "i-ph-desktop",
  mobile: "i-ph-device-mobile",
};

/**
 * The canvas's tools, in a toolbar floating at the bottom of the canvas it
 * belongs to: undo and redo of the mode's history, then, in Pages, the
 * comment tool, the page width and Real data, then light or dark for the
 * canvas alone (Shift+D), and, in Pages, the design system chip. It hides in
 * Preview, where a click belongs to the page.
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
  isPreviewing,
  hasRealData,
  realData,
  width,
} = props.workbench;
const { isPlacing } = props.workbench.pins;

const isPages = computed(() => mode.value === "pages");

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

function pageTools(): CanvasTool[][] {
  if (!isPages.value) return [];
  const comment: CanvasTool = {
    id: "comment",
    icon: "i-ph-chat-circle-dots",
    label: t("dms.mockup.comment_hint"),
    shortcut: "comment",
    isPressed: isPlacing.value,
    isDisabled: isPreviewing.value,
    marker: { "data-dms-mockup-comment": "" },
    run: () => (isPlacing.value = !isPlacing.value),
  };
  if (isOverview.value) return [[comment]];
  const widths = MOCKUP_WIDTH_OPTIONS.map((option): CanvasTool => ({
    id: `width-${option}`,
    icon: WIDTH_ICONS[option],
    label: t(`dms.mockup.width_${option}`),
    isPressed: option === width.value,
    marker: { "data-dms-mockup-width": option },
    run: () => (width.value = option),
  }));
  return [[comment], widths];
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

const groups = computed(() => [historyTools(), ...pageTools(), [schemeTool()]]);
</script>

<template>
  <div
    v-if="!isPreviewing"
    class="pointer-events-none absolute inset-x-0 bottom-4 z-30 flex justify-center"
    data-dms-canvas-tools
  >
    <div
      class="border-default bg-default pointer-events-auto flex items-center gap-1 rounded-xl border p-1 shadow-lg"
      role="toolbar"
      :aria-label="t('dms.mockup.canvas_tools')"
      data-dms-canvas-toolbar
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
      <template v-if="isPages && hasRealData">
        <span
          class="mx-0.5 h-5 w-px shrink-0 bg-(--ui-border)"
          aria-hidden="true"
        />
        <MockupShortcutTip :label="t('dms.mockup.real_data_hint')">
          <USwitch
            v-model="realData"
            size="sm"
            class="px-1.5"
            :label="t('dms.mockup.real_data')"
            data-dms-mockup-real-data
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
