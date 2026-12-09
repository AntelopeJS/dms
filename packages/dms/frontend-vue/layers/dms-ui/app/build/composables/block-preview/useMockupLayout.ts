import {
  computed,
  ref,
  shallowRef,
  watch,
  type ComputedRef,
  type Ref,
  type ShallowRef,
} from "vue";
import type {
  PreviewBlockRect,
  PreviewItemRect,
  PreviewRect,
} from "../../utils/blockPreviewMessages";
import { sameBlockItem, type BlockItemAddress } from "../../utils/blockItems";
import { layoutPathFor, type MockupPageState } from "../../utils/mockup";
import { itemAt, itemLabel } from "../../utils/mockupItems";
import type { MockupSpecNode } from "../../utils/mockupSpec";
import type { MockupCatalog } from "./useMockupCatalog";

/** Where the selected block is drawn, which its toolbar sits on, and the selected item of its static items, which is outlined in the block's place. */
export interface MockupSelectedBox {
  rect: PreviewRect;
  /** The block's type, which its toolbar names. */
  label: string;
  item?: { rect: PreviewRect; label: string };
}

interface LayoutOptions {
  /** The open page as compiled: its layout paths. */
  page: ComputedRef<MockupPageState | undefined>;
  /** The revision of the compiled state the preview draws. */
  revision: ComputedRef<number | undefined>;
  selection: Ref<string | undefined>;
  selectedNode: ComputedRef<MockupSpecNode | undefined>;
  catalog: MockupCatalog;
}

/** What the preview drew, and what is selected in it. */
export interface MockupLayout {
  rects: ShallowRef<PreviewBlockRect[]>;
  /** The item of the selected block's static items that is selected, when one is: it belongs to the selection and goes with it. */
  itemSelection: Ref<BlockItemAddress | undefined>;
  /** Where the selected block, or its selected item, is drawn; undefined until the preview draws the edited spec. */
  selected: ComputedRef<MockupSelectedBox | undefined>;
  /** Takes the boxes the preview reports for the state it draws now: its blocks, and the static items of its list blocks. */
  setLayout: (blocks: PreviewBlockRect[], items?: PreviewItemRect[]) => void;
  /** Marks the drawn boxes stale until the next state: after an undo or a redo. */
  markMoved: () => void;
  /** Trusts the drawn boxes again: a write that changes nothing on screen. */
  settle: () => void;
  /** Selects `item` of the selected block when that block holds it; no item otherwise. */
  selectItem: (item?: BlockItemAddress) => void;
}

interface DrawnBoxes {
  blocks: PreviewBlockRect[];
  items: PreviewItemRect[];
  item: BlockItemAddress | undefined;
}

function boxOf(
  options: LayoutOptions,
  drawn: DrawnBoxes,
): MockupSelectedBox | undefined {
  const { page, selection, selectedNode, catalog } = options;
  const node = selectedNode.value;
  const path =
    page.value && selection.value
      ? layoutPathFor(page.value, selection.value)
      : undefined;
  const rect = drawn.blocks.find((block) => block.path === path)?.rect;
  if (!node || !rect) return undefined;
  const label = node.type ?? node.componentName ?? "";
  const { item } = drawn;
  if (!item) return { rect, label };
  const box = drawn.items.find(
    (entry) => entry.path === path && sameBlockItem(entry, item),
  );
  const block = catalog.byType.value.get(node.type ?? "");
  return (
    box && { rect, label, item: { rect: box.rect, label: itemLabel(block, item) } }
  );
}

/**
 * The boxes the preview last drew, for the blocks and for the static items of
 * its list blocks, and the box of what is selected. The boxes are stale from
 * an edit that moves blocks until the preview draws the state it compiles to.
 * An item selection ends with its block's selection, and with the item.
 */
export function useMockupLayout(options: LayoutOptions): MockupLayout {
  const { selection, selectedNode } = options;
  const rects = shallowRef<PreviewBlockRect[]>([]);
  const itemRects = shallowRef<PreviewItemRect[]>([]);
  const itemSelection = ref<BlockItemAddress>();
  const movedAt = ref<number>();

  watch(selection, () => (itemSelection.value = undefined), { flush: "sync" });
  watch(selectedNode, (node) => {
    const item = itemSelection.value;
    if (item && !itemAt(node, item)) itemSelection.value = undefined;
  });

  return {
    rects,
    itemSelection,
    selected: computed(() =>
      movedAt.value === undefined
        ? boxOf(options, {
            blocks: rects.value,
            items: itemRects.value,
            item: itemSelection.value,
          })
        : undefined,
    ),
    setLayout: (blocks, items = []) => {
      rects.value = blocks;
      itemRects.value = items;
      const drawn = options.revision.value ?? -1;
      if (movedAt.value !== undefined && drawn > movedAt.value) {
        movedAt.value = undefined;
      }
    },
    markMoved: () => (movedAt.value = options.revision.value ?? -1),
    settle: () => (movedAt.value = undefined),
    selectItem: (item) => {
      itemSelection.value =
        item && itemAt(selectedNode.value, item) ? item : undefined;
    },
  };
}
