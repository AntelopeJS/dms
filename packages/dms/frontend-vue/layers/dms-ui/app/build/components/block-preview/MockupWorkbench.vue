<script setup lang="ts">
import { computed, onMounted, ref, watch } from "vue";
import { useMockupWorkbench } from "../../composables/block-preview/useMockupWorkbench";
import type { MockupDataMode, MockupWidth } from "../../utils/mockup";
import { drawnModes, type MockupMode } from "../../utils/mockupModes";
import { MOCKUP_MODE_VIEWS } from "./mockupModeViews";
import MockupHealthPanel from "./MockupHealthPanel.vue";
import MockupPromptModal from "./MockupPromptModal.vue";
import MockupShortcutsModal from "./MockupShortcutsModal.vue";
import MockupStatusBanners from "./MockupStatusBanners.vue";
import MockupTopBar from "./MockupTopBar.vue";
import DesignStartModal from "./design-system/start/DesignStartModal.vue";

/**
 * One mockup, live. A click selects a block to edit the spec in place:
 * add, move, duplicate, remove and restyle blocks, edit pages, each edit
 * written to `spec.json` at once, with undo and redo. The Comment tool drops
 * a pin with a note for the AI on a block or on the page; pins are dragged
 * to another spot at any time, and "Resolve with AI" hands the open ones to
 * the assistant. The page is drawn by the real block preview in an iframe,
 * inside the sidebar of the mockup's pages; data wiring is never edited here,
 * but handed to the AI. A page converted from a live page reads its live
 * routes while Real data is on, the default; any other page reads its
 * fixtures alone. Only the open comments show on the current spec. The
 * History panel lists the versions of the spec, with how many comments were
 * pinned on each; one picked is drawn read-only in place of the current
 * spec, with the comments pinned on it, until the viewer goes back to it or
 * restores it. The Overview is the mockup's home, to look at and comment on,
 * never to edit: it shows while no page is open, and stays mounted, hidden,
 * while one is, so coming back to it boots nothing. The page's own frame
 * boots once the Overview settled and stays; a page opened from the Overview
 * shows its capture until the frame drew it, and one opened from another
 * page keeps that page on screen until then (`useMockupViewerActivation`).
 * A page opened from the Overview shows a ✕, which, as Escape once nothing
 * else takes it, goes back to it; each page opened is a new entry of the
 * browser's history. A page fits the canvas's width until it is zoomed, with
 * Ctrl or ⌘ and the wheel, a pinch, or the toolbar, around the pointer; it
 * never pans sideways. Preview hands every click to the page
 * (`useMockupToolModes`). The top bar's Database switch puts the DB explorer
 * over the canvas. The sidebar's Modules button opens the module store. A
 * module with tenancy, such as `saas`, puts the mockup in SaaS mode, on the
 * first tenant until another is picked. Export PDF prints the mockup as
 * `mockup_export_pdf` does.
 * The workbench draws the top bar and, under it, the view of the current
 * mode: Pages, described above, or Design system, the project's design
 * system drawn on a board and tuned from its inspector. The top bar counts
 * the mockup's health, which its panel lists with "Go to". A mode's view is
 * drawn the first time it is opened and stays mounted, hidden, while another
 * shows, so the page previews of Pages never load again. The mode and the
 * Components selection live in the URL, so a reload reopens them; a mode
 * other than Pages is drawn once the workbench is mounted in the browser.
 */
const props = defineProps<{
  name: string;
  initialWidth?: MockupWidth;
  initialData?: MockupDataMode;
  /** The tenant SaaS mode starts on, when the page's query names one. */
  initialTenant?: string;
}>();

const workbench = useMockupWorkbench(props);
const {
  mode,
  editor,
  hasRequestFailed,
  history,
  handoff,
  showsShortcuts,
  design,
  designStart,
  canvasScheme,
  health,
} = workbench;

const opened = ref<ReadonlySet<MockupMode>>(new Set([mode.value]));
watch(mode, (shown) => (opened.value = new Set([...opened.value, shown])));
const isMounted = ref(false);
onMounted(() => (isMounted.value = true));
const drawn = computed(() => drawnModes(opened.value, isMounted.value));
</script>

<template>
  <div
    class="bg-default flex h-dvh flex-col"
    data-dms-mockup-viewer
    data-dms-chrome
  >
    <MockupTopBar :workbench="workbench" />
    <MockupStatusBanners
      :has-save-failed="editor.hasFailed.value"
      :has-request-failed="hasRequestFailed"
      :history="history"
    />
    <template v-for="view in drawn" :key="view">
      <component
        :is="MOCKUP_MODE_VIEWS[view]"
        v-show="view === mode"
        :workbench="workbench"
        :data-dms-mockup-mode-view="view"
      />
    </template>
    <MockupPromptModal v-model:prompt="handoff.fallback.value" />
    <MockupShortcutsModal v-model:open="showsShortcuts" />
    <DesignStartModal
      :flow="designStart"
      :design="design"
      :scheme="canvasScheme"
    />
    <MockupHealthPanel :health="health" />
  </div>
</template>
