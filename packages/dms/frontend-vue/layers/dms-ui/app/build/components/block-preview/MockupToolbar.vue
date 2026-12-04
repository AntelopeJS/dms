<script setup lang="ts">
import { computed } from "vue";
import { useColorMode } from "@vueuse/core";
import type { MockupOverview } from "../../composables/block-preview/useMockupOverview";
import type { MockupPageZoom } from "../../composables/block-preview/useMockupPageZoom";
import type { MockupViewerTool } from "../../composables/block-preview/useMockupViewerTool";
import { zoomPercent } from "../../../components/flow-canvas/canvasCamera";
import { currentSketchScheme } from "../../utils/sketch";
import MockupShortcutTip from "./MockupShortcutTip.vue";

/**
 * The viewer's floating toolbar, centered at the bottom of the canvas, the
 * same in the Overview and on a page: the Select and Hand tools, undo and
 * redo, comment, the color mode,
 * the zoom out, its level and in, and fit, of the Overview's camera while it
 * shows and of the page's zoom otherwise. This component reads the zoom on
 * every change, through `pageScale` for a page, so a zoom redraws these
 * buttons: the Overview's frames redraw only when the zoom crosses the Open
 * button's threshold, and the CSS custom property `--dms-zoom` keeps their
 * pieces at their screen size. Select, Hand and Comment are one exclusive
 * set: choosing Select or Hand disarms Comment, and the Hand shows as chosen
 * while Space is held.
 */
const props = defineProps<{
  canUndo: boolean;
  canRedo: boolean;
  /** Whether the Overview shows, whose camera the zoom buttons move; the open page's zoom otherwise. */
  isOverview: boolean;
  overview: MockupOverview;
  page: MockupPageZoom;
  /** The open page's zoom now, 1 being 100%. */
  pageScale: () => number;
  /** Whether Space is held, which turns the Hand on for that time. */
  isSpaceHeld: boolean;
}>();
const isPlacing = defineModel<boolean>("placing", { required: true });
const tool = defineModel<MockupViewerTool>("tool", { required: true });
const emit = defineEmits<{
  undo: [];
  redo: [];
}>();

const { t } = useI18n();
const { store: colorMode } = useColorMode();
const percent = computed(() =>
  zoomPercent(
    props.isOverview ? props.overview.camera.value.zoom : props.pageScale(),
  ),
);
const fitLabel = computed(() =>
  t(props.isOverview ? "dms.mockup.overview_fit" : "dms.mockup.page_fit"),
);

function step(direction: 1 | -1): void {
  if (props.isOverview) props.overview.step(direction);
  else props.page.step(direction);
}

function fit(): void {
  if (props.isOverview) props.overview.fitAll();
  else props.page.fit();
}
const isDark = computed(() => currentSketchScheme() === "dark");
const isHand = computed(() => tool.value === "hand" || props.isSpaceHeld);
const isPointer = computed(() => !isHand.value && !isPlacing.value);

function choose(next: MockupViewerTool): void {
  tool.value = next;
  isPlacing.value = false;
}

/** Switches the dashboard's color mode through the color-mode store Nuxt UI shares, which the dashboard keeps as the user's preference, and which redraws the page in the other theme. */
function toggleTheme(): void {
  colorMode.value = isDark.value ? "light" : "dark";
}
</script>

<template>
  <div
    class="border-default bg-default flex items-center gap-1 rounded-full border px-2 py-1.5 shadow-lg"
    role="toolbar"
    :aria-label="t('dms.mockup.viewer_tools')"
    :data-dms-mockup-zoom-scope="isOverview ? 'overview' : 'page'"
    data-dms-mockup-viewer-toolbar
  >
    <div class="flex items-center gap-0.5">
      <MockupShortcutTip
        :label="t('dms.mockup.tool_pointer')"
        shortcut="pointer_tool"
      >
        <UButton
          size="sm"
          color="neutral"
          :variant="isPointer ? 'soft' : 'ghost'"
          icon="i-ph-cursor"
          class="rounded-full"
          :aria-label="t('dms.mockup.tool_pointer')"
          :aria-pressed="isPointer"
          data-dms-mockup-tool-pointer
          @click="choose('pointer')"
        />
      </MockupShortcutTip>
      <MockupShortcutTip
        :label="t('dms.mockup.tool_hand')"
        shortcut="hand_tool"
      >
        <UButton
          size="sm"
          color="neutral"
          :variant="isHand ? 'soft' : 'ghost'"
          icon="i-ph-hand"
          class="rounded-full"
          :aria-label="t('dms.mockup.tool_hand')"
          :aria-pressed="isHand"
          data-dms-mockup-tool-hand
          @click="choose('hand')"
        />
      </MockupShortcutTip>
    </div>
    <div
      class="bg-accented h-5 w-px"
      role="separator"
      aria-orientation="vertical"
    />
    <div class="flex items-center gap-0.5">
      <MockupShortcutTip :label="t('dms.mockup.undo')" shortcut="undo">
        <UButton
          size="sm"
          color="neutral"
          variant="ghost"
          icon="i-ph-arrow-counter-clockwise"
          class="rounded-full"
          :disabled="!canUndo"
          :aria-label="t('dms.mockup.undo')"
          data-dms-mockup-undo
          @click="emit('undo')"
        />
      </MockupShortcutTip>
      <MockupShortcutTip :label="t('dms.mockup.redo')" shortcut="redo">
        <UButton
          size="sm"
          color="neutral"
          variant="ghost"
          icon="i-ph-arrow-clockwise"
          class="rounded-full"
          :disabled="!canRedo"
          :aria-label="t('dms.mockup.redo')"
          data-dms-mockup-redo
          @click="emit('redo')"
        />
      </MockupShortcutTip>
    </div>
    <div
      class="bg-accented h-5 w-px"
      role="separator"
      aria-orientation="vertical"
    />
    <MockupShortcutTip :label="t('dms.mockup.comment_hint')" shortcut="comment">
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
    <div
      class="bg-accented h-5 w-px"
      role="separator"
      aria-orientation="vertical"
    />
    <div
      class="flex items-center gap-0.5"
      role="group"
      :aria-label="t('dms.mockup.overview_zoom')"
      data-dms-mockup-overview-zoom
    >
      <MockupShortcutTip :label="t('dms.mockup.overview_zoom_out')">
        <UButton
          size="sm"
          color="neutral"
          variant="ghost"
          icon="i-ph-minus"
          class="rounded-full"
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
          size="sm"
          color="neutral"
          variant="ghost"
          icon="i-ph-plus"
          class="rounded-full"
          :aria-label="t('dms.mockup.overview_zoom_in')"
          data-dms-mockup-overview-zoom-in
          @click="step(1)"
        />
      </MockupShortcutTip>
    </div>
    <div
      class="bg-accented h-5 w-px"
      role="separator"
      aria-orientation="vertical"
    />
    <MockupShortcutTip :label="fitLabel" shortcut="fit_all">
      <UButton
        size="sm"
        color="neutral"
        variant="ghost"
        icon="i-ph-arrows-out"
        class="rounded-full"
        :aria-label="fitLabel"
        data-dms-mockup-overview-fit
        @click="fit"
      />
    </MockupShortcutTip>
  </div>
</template>
