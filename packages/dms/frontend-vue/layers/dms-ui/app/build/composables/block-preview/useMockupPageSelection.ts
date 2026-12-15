import { computed, ref, watch, type Ref } from "vue";

interface PageSelectionOptions {
  /** The open page's index in the spec. */
  pageIndex: Readonly<Ref<number>>;
  /** The block pointer to use, when the caller shares it. */
  selection?: Ref<string | undefined>;
}

/**
 * What is selected on the open page: a block, by its spec pointer, or the
 * page's header. The two exclude each other: every write of `selection`, a
 * deselect that changes nothing included, ends the header's selection, and so
 * does a change of page.
 */
export function useMockupPageSelection(options: PageSelectionOptions) {
  const block = options.selection ?? ref<string>();
  const isPageSelected = ref(false);
  const selection = computed({
    get: () => block.value,
    set: (pointer) => {
      block.value = pointer;
      isPageSelected.value = false;
    },
  });
  watch(options.pageIndex, () => (isPageSelected.value = false));
  return {
    /** The pointer of the selected block. */
    selection,
    /** Clears the selection, and keeps the page header selected when `keepsPage` says so. */
    deselect: (keepsPage = false): void => {
      const keeps = keepsPage && isPageSelected.value;
      selection.value = undefined;
      isPageSelected.value = keeps;
    },
    /** Whether the page header is the selection. */
    pageSelected: isPageSelected,
    /** Selects the page header, which deselects the block. */
    selectPage: (): void => {
      selection.value = undefined;
      isPageSelected.value = true;
    },
  };
}
