import { ref, type Ref, watch } from "vue";
import type { MockupPageState } from "../../utils/mockup";
import type { MockupMode } from "../../utils/mockupModes";
import {
  editedIndex,
  type MockupSpecDocument,
  pageIndexOf,
  parseNodePointer,
} from "../../utils/mockupSpec";
import { drawnPageId } from "./useMockupWarningFocus";

/** A place of the mockup: a page, and the spec pointer of a block on it, none for the page itself. */
export interface MockupPlace {
  page: string;
  pointer?: string;
}

/**
 * "Go to" from the Design system tab: back to Pages, the page opened, then its
 * block selected once that page is the one shown, since opening a page drops
 * a selection made on another. A page merged into another one is opened as
 * the page it is drawn on.
 */
export function useMockupGoTo(workbench: {
  mode: Ref<MockupMode>;
  openPage: (id: string) => void;
  pageIndex: Readonly<Ref<number>>;
  /** The spec: a change of it can bring the page in view. */
  spec: Readonly<Ref<MockupSpecDocument | undefined>>;
  /** The compiled pages the viewer draws. */
  pages: Readonly<Ref<readonly Pick<MockupPageState, "id" | "paths">[]>>;
  /** The spec pointer of the block selected in Pages. */
  selection: Ref<string | undefined>;
}): (place: MockupPlace) => void {
  const pending = ref<{ pointer: string; shownAt: number | undefined }>();

  function selectPending(): void {
    const target = pending.value;
    if (!target || target.shownAt !== workbench.pageIndex.value) return;
    pending.value = undefined;
    workbench.selection.value = target.pointer;
  }

  watch([workbench.pageIndex, workbench.spec], selectPending);

  return ({ page, pointer }) => {
    const spec = workbench.spec.value;
    const lead =
      spec && drawnPageId(workbench.pages.value, spec, pageIndexOf(spec, page));
    const isMerged = lead !== undefined && lead !== page;
    workbench.mode.value = "pages";
    workbench.openPage(lead ?? page);
    pending.value = pointer
      ? {
          pointer,
          shownAt: isMerged
            ? editedIndex(spec, lead)
            : parseNodePointer(pointer)?.page,
        }
      : undefined;
    selectPending();
  };
}
