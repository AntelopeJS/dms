import {
  computed,
  watch,
  type ComputedRef,
  type Ref,
  type ShallowRef,
} from "vue";
import type {
  PreviewBlockRect,
  PreviewItemRect,
  PreviewOpenMessage,
} from "../../utils/blockPreviewMessages";
import type { BlockItemAddress } from "../../utils/blockItems";
import { specPointerFor, type MockupPageState } from "../../utils/mockup";
import { newBlock, type MockupNewBlock } from "../../utils/mockupCatalog";
import {
  insertionAfter,
  type MockupDrag,
  type MockupDropTarget,
} from "../../utils/mockupDrop";
import { editTargets, type MockupEdit } from "../../utils/mockupEdit";
import { outlineRows, type MockupOutlineRow } from "../../utils/mockupOutline";
import {
  nodeAt,
  pageFixtures,
  parseNodePointer,
  type MockupSpecNode,
} from "../../utils/mockupSpec";
import type { MockupCatalog } from "./useMockupCatalog";
import { useLayerDragging, type LayerDragging } from "./useLayerDragging";
import { useMockupLayout, type MockupSelectedBox } from "./useMockupLayout";
import { followNode } from "./mockupAdoptedPointer";
import {
  useMockupDragging,
  useMockupPlacing,
  type MockupPlacing,
} from "./useMockupDropping";
import { useInlineText, type MockupInlineText } from "./useInlineText";
import { useMockupNodeActions } from "./useMockupNodeActions";
import { useMockupPageSelection } from "./useMockupPageSelection";
import type { MockupSpecEditor } from "./useMockupSpec";

interface EditingOptions {
  editor: MockupSpecEditor;
  catalog: MockupCatalog;
  /** The open page as compiled: its layout paths. */
  page: ComputedRef<MockupPageState | undefined>;
  /** The open page's index in the spec. */
  pageIndex: ComputedRef<number>;
  /** Opens another page, after a page edit. */
  openPage: (id: string) => void;
  /** The revision of the compiled state the preview draws. */
  revision: ComputedRef<number | undefined>;
  /** The selection to use, when the caller shares it. */
  selection?: Ref<string | undefined>;
  /** Runs each time the user picks a block in the Layers list, including the one already selected. */
  onSelect?: () => void;
  /** Runs when the user double-clicks a block on the page: brings the inspector into view, and is true when it was out of view, which lays the page out again. */
  onOpen?: () => boolean;
  /** Whether another viewer holds the block at a pointer, or one it sits in or holds: an edit of such a block changes nothing. */
  isHeld?: (pointer: string) => boolean;
  /** Who holds each block another viewer edits, by pointer, which the outline names. */
  holders?: ComputedRef<ReadonlyMap<string, string>>;
}

/** Edit mode's state: what is selected, dragged, armed and edited in place, and the actions on it. */
export interface MockupEditing {
  /** The pointer of the selected block. Any write to it, a deselect that changes nothing included, ends the page header's selection. */
  selection: Ref<string | undefined>;
  /** Whether the open page's header is the selection: never while a block is, and it ends with a change of page. */
  pageSelected: Readonly<Ref<boolean>>;
  /** The item of the selected block's static items that is selected, when one is: it belongs to `selection` and goes with it. */
  itemSelection: Ref<BlockItemAddress | undefined>;
  /** The open page's blocks as the Layers panel lists them; none without a spec. */
  rows: ComputedRef<MockupOutlineRow[]>;
  rects: ShallowRef<PreviewBlockRect[]>;
  drag: Ref<MockupDrag | undefined>;
  /** The block armed for a click on the page; none while nothing is. */
  placing: Ref<MockupPlacing | undefined>;
  /** Where a drag, or the armed block, would land now. */
  drop: Ref<MockupDropTarget | undefined>;
  /** The Layers tab's drag of a node onto a row. */
  layers: LayerDragging;
  text: Ref<MockupInlineText | undefined>;
  /** Where the selected block, or its selected item, is drawn; undefined until the preview draws the edited spec. */
  selected: ComputedRef<MockupSelectedBox | undefined>;
  canMoveUp: ComputedRef<boolean>;
  canMoveDown: ComputedRef<boolean>;
  edit: (edit: MockupEdit, coalesceKey?: string) => void;
  /** Takes the boxes the preview reports for the state it draws now: its blocks, and the static items of its list blocks. */
  setLayout: (blocks: PreviewBlockRect[], items?: PreviewItemRect[]) => void;
  /** Marks the drawn boxes stale until the next state: after an undo or a redo. */
  markMoved: () => void;
  /** Trusts the drawn boxes again: a write that changes nothing on screen. */
  settle: () => void;
  /** Selects the open page's header, which deselects the block. */
  selectPage: () => void;
  /** Selects the block at `layoutPath`, and the item of its static items `item` names; a block that holds no such item is selected alone. False, with the selection left as it was, while an edit is not written yet. */
  selectPath: (layoutPath: string, item?: BlockItemAddress) => boolean;
  /** Selects the node at `pointer` alone and reveals its panel, its selected item dropped even when it was already selected. */
  selectBlock: (pointer: string) => void;
  moveBy: (delta: number) => void;
  /** Selects the block `delta` places along its siblings; stays put at either end. */
  selectSibling: (delta: number) => void;
  duplicate: () => void;
  remove: () => void;
  /** Arms a block of the catalog: the next click on the page drops it there. */
  armPlacing: (type: string) => void;
  /** Disarms the armed block; false when none was. */
  cancelPlacing: () => boolean;
  /** Follows the pointer over the page while a block is armed; undefined when it left. */
  hoverPlacing: (point: { x: number; y: number } | undefined) => void;
  /** Drops the armed block where the page was clicked. */
  placeAt: (point: { x: number; y: number }) => void;
  /** Inserts the armed block right after the selection; false when none is armed or selected. */
  insertPlaced: () => boolean;
  replaceWith: (pointer: string, type: string) => void;
  dragOver: (point: { x: number; y: number }) => void;
  dropAt: (point: { x: number; y: number }) => void;
  /**
   * Selects the block double-clicked on the page and brings the inspector
   * into view, then edits the text double-clicked in place: at once, or once
   * the page reports its next layout when the inspector came into view, which
   * this is then true for.
   */
  openBlock: (message: PreviewOpenMessage) => boolean;
  commitText: (value: string) => void;
}

interface EditingCore {
  options: EditingOptions;
  catalog: MockupCatalog;
  spec: MockupSpecEditor["spec"];
  selection: Ref<string | undefined>;
  edit: (next: MockupEdit, coalesceKey?: string) => void;
  /** A new block of `type` for the open page, or for the spec page of the block it replaces, by pointer: the fixtures it adds take keys free on that page. */
  newNode: (type: string, replaced?: string) => MockupNewBlock;
  pageId: () => string | undefined;
}

/** Whether the open page draws a block of the spec page at `index`: the page itself, or one of the pages extending the same target that the open page merges. */
function drawsSpecPage(options: EditingOptions, index: number): boolean {
  if (index === options.pageIndex.value) return true;
  const page = options.page.value;
  return (
    page !== undefined &&
    Object.values(page.paths).some(
      (pointer) => parseNodePointer(pointer)?.page === index,
    )
  );
}

function watchSelection(
  core: EditingCore,
  selectedNode: ComputedRef<MockupSpecNode | undefined>,
  text: Ref<MockupInlineText | undefined>,
): void {
  const { options, spec, selection } = core;
  watch([spec, () => options.pageIndex.value], () => {
    if (selection.value !== undefined && !selectedNode.value) {
      selection.value = undefined;
    }
    const address = selection.value && parseNodePointer(selection.value);
    if (address && !drawsSpecPage(options, address.page)) {
      selection.value = undefined;
    }
  });
  watch(options.editor.adoption, () => (text.value = undefined), {
    flush: "sync",
  });
  followNode(options.editor.adoption, selection);
}

/** Wires edit mode: every action becomes one reducer edit, whose result picks the selection. */
export function useMockupEditing(options: EditingOptions): MockupEditing {
  const { editor, catalog } = options;
  const { selection, deselect, ...pageSelection } =
    useMockupPageSelection(options);
  const spec = editor.spec;
  const core: EditingCore = {
    options,
    catalog,
    spec,
    selection,
    edit,
    newNode,
    pageId,
  };
  const selectedNode = computed(() =>
    spec.value && selection.value
      ? nodeAt(spec.value, selection.value)
      : undefined,
  );
  const layout = useMockupLayout({
    page: options.page,
    revision: options.revision,
    selection,
    selectedNode,
  });
  const { rects, markMoved } = layout;
  const dragging = useMockupDragging(core, rects);
  const { drag, drop, dragOver, dropAt } = dragging;
  const layers = useLayerDragging(core);
  const { text, openBlock, laidOut, commitText } = useInlineText(core, rects);
  watchSelection(core, selectedNode, text);

  function edit(next: MockupEdit, coalesceKey?: string): void {
    if (editTargets(next).some((pointer) => options.isHeld?.(pointer))) return;
    const result = editor.apply(next, coalesceKey);
    if (!result || next.kind === "setTitle" || next.kind === "setDesign") {
      return;
    }
    if (next.kind !== "setOption" && next.kind !== "setText") markMoved();
    if (result.page !== undefined) {
      options.openPage(result.page);
      deselect(next.kind === "updatePage");
      return;
    }
    selection.value = result.select;
  }

  function selectPath(layoutPath: string, item?: BlockItemAddress): boolean {
    if (editor.isPending.value) return false;
    const page = options.page.value;
    selection.value = page ? specPointerFor(page, layoutPath) : undefined;
    layout.selectItem(item);
    return true;
  }

  function newNode(type: string, replaced = ""): MockupNewBlock {
    const block = catalog.byType.value.get(type);
    const at = parseNodePointer(replaced)?.page ?? options.pageIndex.value;
    const page = spec.value?.pages[at];
    return block
      ? newBlock(block, catalog.byType.value, page ? pageFixtures(page) : {})
      : { node: { type }, fixtures: {} };
  }

  function pageId(): string | undefined {
    return spec.value?.pages[options.pageIndex.value]?.id;
  }

  function addBlock(type: string): void {
    const page = pageId();
    if (!spec.value || !page) return;
    const at = insertionAfter(
      spec.value,
      options.pageIndex.value,
      selection.value,
      type,
      catalog.byType.value,
    );
    edit({ kind: "insertNode", page, ...at, ...newNode(type) });
  }

  const placement = useMockupPlacing(core, dragging, addBlock);
  const nodeActions = useMockupNodeActions(core);

  return {
    selection,
    ...pageSelection,
    itemSelection: layout.itemSelection,
    rows: computed(() =>
      spec.value
        ? outlineRows(
            spec.value,
            options.pageIndex.value,
            catalog.byType.value,
            options.holders?.value,
          )
        : [],
    ),
    rects,
    drag,
    drop,
    layers,
    text,
    selected: layout.selected,
    edit,
    setLayout: (blocks, items) => {
      layout.setLayout(blocks, items);
      laidOut();
    },
    markMoved,
    settle: layout.settle,
    selectPath,
    selectBlock: (pointer) => {
      selection.value = pointer;
      layout.selectItem(undefined);
      options.onSelect?.();
    },
    ...nodeActions,
    ...placement,
    replaceWith: (pointer, type) =>
      edit({ kind: "replaceNode", pointer, ...newNode(type, pointer) }),
    dragOver,
    dropAt,
    openBlock,
    commitText,
  };
}
