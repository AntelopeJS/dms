import { ref, type Ref, watch } from "vue";
import type { MockupMode } from "../../utils/mockupModes";
import { parseNodePointer } from "../../utils/mockupSpec";

/** A place of the mockup: a page, and the spec pointer of a block on it, none for the page itself. */
export interface MockupPlace {
  page: string;
  pointer?: string;
}

/**
 * "Go to" from the Design system tab: back to Pages, the page opened, then its
 * block selected once that page is the one shown, since opening a page drops
 * a selection made on another.
 */
export function useMockupGoTo(workbench: {
  mode: Ref<MockupMode>;
  openPage: (id: string) => void;
  pageIndex: Readonly<Ref<number>>;
  /** The spec: a change of it can bring the page in view. */
  spec: Readonly<Ref<unknown>>;
  /** The spec pointer of the block selected in Pages. */
  selection: Ref<string | undefined>;
}): (place: MockupPlace) => void {
  const pending = ref<string>();

  function selectPending(): void {
    const pointer = pending.value;
    const address = pointer ? parseNodePointer(pointer) : undefined;
    if (!pointer || address?.page !== workbench.pageIndex.value) return;
    pending.value = undefined;
    workbench.selection.value = pointer;
  }

  watch([workbench.pageIndex, workbench.spec], selectPending);

  return (place) => {
    workbench.mode.value = "pages";
    workbench.openPage(place.page);
    pending.value = place.pointer;
    selectPending();
  };
}
