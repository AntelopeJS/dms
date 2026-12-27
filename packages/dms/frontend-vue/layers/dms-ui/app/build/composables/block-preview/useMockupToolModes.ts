import { computed, nextTick, onMounted, ref, watch, type Ref } from "vue";
import { detach } from "../detach";
import { previewInspectMessage } from "../../utils/blockPreviewMessages";
import type { MockupEditing } from "./useMockupEditing";
import type { MockupPins } from "./useMockupPins";
import type { PreviewFrame } from "./usePreviewFrame";

/** `sessionStorage` key of whether the viewer of mockup `name` is in Preview. */
export const mockupPreviewingStorageKey = (name: string): string =>
  `dms-mockup-previewing:${name}`;

function readPreviewing(name: string): boolean {
  try {
    return sessionStorage.getItem(mockupPreviewingStorageKey(name)) === "true";
  } catch {
    return false;
  }
}

function storePreviewing(name: string, isOn: boolean): void {
  try {
    if (isOn) sessionStorage.setItem(mockupPreviewingStorageKey(name), "true");
    else sessionStorage.removeItem(mockupPreviewingStorageKey(name));
  } catch {
    return;
  }
}

interface ToolModesOptions {
  /** The mockup's name, which the tab keeps its Preview under. */
  name: string;
  editing: MockupEditing;
  pins: MockupPins;
  isOverview: Readonly<Ref<boolean>>;
  post: PreviewFrame["post"];
  /** Gives the focus to the canvas, once the page shows. */
  focusCanvas: () => void;
}

/**
 * The modes the canvas is in: Preview hands every click to the page, so no
 * block stays selected or armed, while the comment tool works in it and its
 * click, once armed, is what a pin takes; a block armed and the comment tool
 * never are both; the Overview places no block and leaves Preview, to comment
 * on every page, and gives the focus back to the page once it shows again.
 * The tab keeps Preview, read once mounted, so a reload, such as the one the
 * dev server makes once an install adds a module's frontend, leaves the
 * viewer in the mode it was in.
 */
export function useMockupToolModes(options: ToolModesOptions) {
  const { editing, pins, post } = options;
  const isPreviewing = ref(false);
  onMounted(() => {
    if (options.isOverview.value) storePreviewing(options.name, false);
    else isPreviewing.value = readPreviewing(options.name);
  });

  watch(isPreviewing, (isOn) => {
    storePreviewing(options.name, isOn);
    if (isOn) {
      editing.selection.value = undefined;
      editing.cancelPlacing();
    }
    post(previewInspectMessage(!isOn));
  });
  watch(
    () => editing.placing.value,
    (armed) => {
      if (armed) pins.isPlacing.value = false;
    },
  );
  watch(
    () => pins.isPlacing.value,
    (armed) => {
      if (armed) editing.cancelPlacing();
    },
  );
  watch(options.isOverview, (isShown) => {
    if (!isShown) {
      detach(nextTick(options.focusCanvas));
      return;
    }
    editing.cancelPlacing();
    isPreviewing.value = false;
  });

  return {
    isPreviewing,
    /** The tool armed, which the banner says; the comment tool and a placed block never are both. */
    mode: computed(() => {
      if (pins.isPlacing.value) return { kind: "comment" as const };
      const armed = editing.placing.value;
      return armed ? { kind: "place" as const, name: armed.name } : undefined;
    }),
  };
}
