<script setup lang="ts">
import { useMockupWorkbench } from "../../composables/block-preview/useMockupWorkbench";
import type { MockupDataMode, MockupWidth } from "../../utils/mockup";
import { MOCKUP_MODE_VIEWS } from "./mockupModeViews";
import MockupModules from "./MockupModules.vue";
import MockupPromptModal from "./MockupPromptModal.vue";
import MockupShortcutsModal from "./MockupShortcutsModal.vue";
import MockupStatusBanners from "./MockupStatusBanners.vue";
import MockupTopBar from "./MockupTopBar.vue";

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
 * workbench draws the top bar and, under it, the view of the mode on screen:
 * Pages, which is the editor described here.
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
} = workbench;
</script>

<template>
  <div class="bg-default flex h-dvh flex-col" data-dms-mockup-viewer>
    <MockupTopBar :workbench="workbench" />
    <MockupStatusBanners
      :has-save-failed="editor.hasFailed.value"
      :has-request-failed="hasRequestFailed"
      :history="history"
    />
    <MockupModules :modules="modules" />
    <component :is="MOCKUP_MODE_VIEWS[mode]" :workbench="workbench" />
    <MockupPromptModal v-model:prompt="handoff.fallback.value" />
    <MockupShortcutsModal v-model:open="showsShortcuts" />
  </div>
</template>
