<script setup lang="ts">
import { computed, onMounted, ref, watch } from "vue";
import { useMockupWorkbench } from "../../composables/block-preview/useMockupWorkbench";
import type { MockupDataMode, MockupWidth } from "../../utils/mockup";
import { drawnModes, type MockupMode } from "../../utils/mockupModes";
import { MOCKUP_MODE_VIEWS } from "./mockupModeViews";
import MockupHealthPanel from "./MockupHealthPanel.vue";
import MockupModules from "./MockupModules.vue";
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
 * routes while Real data is on, which it is unless the developer turns it
 * off; any other page reads its fixtures alone. Only the open comments show
 * on the current spec. The History panel lists the versions of the spec, with
 * how many comments were pinned on each; one picked is drawn read-only in
 * place of the current spec, with the comments pinned on it, resolved or not,
 * until the viewer goes back to it or restores it. The Overview is the
 * mockup's home: it lays every page of what is on screen side by side, to
 * look at and comment on, never to edit, and shows while no page is open. A
 * page opened from it shows a ✕, which, as Escape once nothing else takes it,
 * goes back to the Overview where it was. Preview hands every click to the
 * page, as the dashboard runs it; Escape leaves it. Each page opened, from
 * the Overview or a link, is a new entry of the browser's history. The
 * workbench draws the top bar and, under it, the view of the current mode:
 * Pages, described above, or Design system, the project's design system
 * drawn on a board and tuned from its inspector. The top bar counts the
 * mockup's health, which its panel lists with "Go to". A mode's view is drawn the
 * first time it is opened and stays mounted, hidden, while another shows,
 * so the page previews of Pages never load again. The mode and the
 * Components selection live in the URL, so a reload reopens them; a mode
 * other than Pages is drawn once the workbench is mounted in the browser.
 */
const props = defineProps<{
  name: string;
  initialWidth?: MockupWidth;
  initialData?: MockupDataMode;
}>();

const workbench = useMockupWorkbench(props);
const {
  mode,
  editor,
  hasRequestFailed,
  history,
  modules,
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
    <MockupModules :modules="modules" />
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
