import {
  computed,
  ref,
  watch,
  type ComputedRef,
  type Ref,
  type ShallowRef,
} from "vue";
import { isString } from "../../../../../dms-core/app/utils/type-check";
import type {
  PreviewBlockRect,
  PreviewFont,
  PreviewItemRect,
  PreviewOpenMessage,
  PreviewRect,
  PreviewText,
} from "../../utils/blockPreviewMessages";
import type { BlockItemAddress } from "../../utils/blockItems";
import { specPointerFor, type MockupPageState } from "../../utils/mockup";
import { newBlock, type MockupNewBlock } from "../../utils/mockupCatalog";
import {
  dropEdit,
  dropTarget,
  insertionAfter,
  type MockupDrag,
  type MockupDropTarget,
} from "../../utils/mockupDrop";
import { editTargets, type MockupEdit } from "../../utils/mockupEdit";
import { outlineRows, type MockupOutlineRow } from "../../utils/mockupOutline";
import {
  nodeAt,
  nodePointer,
  pageFixtures,
  parentPointer,
  parseNodePointer,
  pointersOfId,
  siblingsAt,
  type MockupSpecDocument,
  type MockupSpecNode,
} from "../../utils/mockupSpec";
import type { MockupCatalog } from "./useMockupCatalog";
import { useLayerDragging, type LayerDragging } from "./useLayerDragging";
import { useMockupLayout, type MockupSelectedBox } from "./useMockupLayout";
import type { MockupAdoption, MockupSpecEditor } from "./useMockupSpec";

/** A text of a block being edited in place, and the option it is. */
export interface MockupInlineText {
  pointer: string;
  key: string;
  value: string;
  rect: PreviewRect;
  font: PreviewFont;
}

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

/** A block armed from the catalog, waiting for a click on the page to drop it. */
export interface MockupPlacing {
  type: string;
  /** The block's name in the catalog, shown beside the pointer. */
  name: string;
}

/** Edit mode's state: what is selected, dragged, armed and edited in place, and the actions on it. */
export interface MockupEditing {
  selection: Ref<string | undefined>;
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
  /** Selects the block at `layoutPath`, and the item of its static items `item` names; a block that holds no such item is selected alone. */
  selectPath: (layoutPath: string, item?: BlockItemAddress) => void;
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

/**
 * Where the node at `pointer` before an outside change is after it, when it
 * has an id no other node carries: undefined once it is gone.
 */
function followedPointer(
  adopted: MockupAdoption,
  pointer: string,
): string | undefined {
  const id = adopted.previous && nodeAt(adopted.previous, pointer)?.id;
  if (id === undefined) return undefined;
  const [only, ...others] = pointersOfId(adopted.next, id);
  return others.length === 0 ? only : undefined;
}

/**
 * Whether `pointer` names the same node before and after an outside change:
 * the same id and type, or, for a node with no id, the very same node.
 */
function isSameNode(adopted: MockupAdoption, pointer: string): boolean {
  const before = adopted.previous && nodeAt(adopted.previous, pointer);
  const after = nodeAt(adopted.next, pointer);
  if (!before || !after || before.type !== after.type) return false;
  return before.id === undefined || after.id === undefined
    ? JSON.stringify(before) === JSON.stringify(after)
    : before.id === after.id;
}

interface EditingCore {
  options: EditingOptions;
  catalog: MockupCatalog;
  spec: MockupSpecEditor["spec"];
  selection: Ref<string | undefined>;
  edit: (next: MockupEdit, coalesceKey?: string) => void;
  newNode: (type: string) => MockupNewBlock;
  pageId: () => string | undefined;
}

function useDragging(core: EditingCore, rects: ShallowRef<PreviewBlockRect[]>) {
  const { options, catalog, spec, edit, newNode, pageId } = core;
  const drag = ref<MockupDrag>();
  const drop = ref<MockupDropTarget>();

  function dropContext() {
    const current = spec.value;
    const page = options.page.value;
    if (!current || !page) return undefined;
    return {
      spec: current,
      page: options.pageIndex.value,
      blocks: rects.value,
      paths: page.paths,
      catalog: catalog.byType.value,
    };
  }

  function targetAt(
    current: MockupDrag | undefined,
    point: { x: number; y: number } | undefined,
  ): MockupDropTarget | undefined {
    const context = dropContext();
    return context && current && point
      ? dropTarget(context, current, point)
      : undefined;
  }

  function dragOver(point: { x: number; y: number }): void {
    drop.value = targetAt(drag.value, point);
  }

  function land(
    current: MockupDrag | undefined,
    point: { x: number; y: number },
  ): void {
    const context = dropContext();
    const page = pageId();
    drop.value = undefined;
    if (!current || !context || !page) return;
    const target = dropTarget(context, current, point);
    edit(dropEdit(current, target, page, () => newNode(current.type)));
  }

  function dropAt(point: { x: number; y: number }): void {
    const current = drag.value;
    drag.value = undefined;
    land(current, point);
  }

  return { drag, drop, dragOver, dropAt, targetAt, land };
}

/** A block armed from the catalog: the drop it would make follows the pointer, a click makes it. */
function usePlacing(
  core: EditingCore,
  dragging: ReturnType<typeof useDragging>,
  addBlock: (type: string) => void,
) {
  const { catalog, selection } = core;
  const { drop, targetAt, land } = dragging;
  const placing = ref<MockupPlacing>();

  function armPlacing(type: string): void {
    const block = catalog.byType.value.get(type);
    placing.value = { type, name: block?.meta.name ?? type };
  }

  function cancelPlacing(): boolean {
    const wasArmed = placing.value !== undefined;
    placing.value = undefined;
    drop.value = undefined;
    return wasArmed;
  }

  function hoverPlacing(point: { x: number; y: number } | undefined): void {
    const armed = placing.value;
    drop.value = targetAt(armed && { kind: "add", type: armed.type }, point);
  }

  function placeAt(point: { x: number; y: number }): void {
    const armed = placing.value;
    placing.value = undefined;
    land(armed && { kind: "add", type: armed.type }, point);
  }

  function insertPlaced(): boolean {
    const armed = placing.value;
    if (!armed || !selection.value) return false;
    cancelPlacing();
    addBlock(armed.type);
    return true;
  }

  return {
    placing,
    armPlacing,
    cancelPlacing,
    hoverPlacing,
    placeAt,
    insertPlaced,
  };
}

/** A text double-clicked as the inspector came into view, edited once the page reports its layout: the block's path, and where the block was. */
interface WaitingText {
  pointer: string;
  path: string;
  text: PreviewText;
  block: PreviewRect | undefined;
}

function useInlineText(
  core: EditingCore,
  rects: ShallowRef<PreviewBlockRect[]>,
) {
  const { options, spec, selection, edit } = core;
  const text = ref<MockupInlineText>();
  let waiting: WaitingText | undefined;

  const rectOf = (path: string) =>
    rects.value.find((block) => block.path === path)?.rect;

  function startText(
    pointer: string,
    found: PreviewText,
    shift = { x: 0, y: 0 },
  ): void {
    const node = spec.value ? nodeAt(spec.value, pointer) : undefined;
    const wanted = found.value.trim();
    const key = Object.entries(node?.options ?? {}).find(
      ([, value]) => isString(value) && value.trim() === wanted,
    )?.[0];
    if (key === undefined) return;
    const { rect } = found;
    text.value = {
      pointer,
      key,
      value: found.value,
      rect: { ...rect, x: rect.x + shift.x, y: rect.y + shift.y },
      font: found.font,
    };
  }

  function openBlock(message: PreviewOpenMessage): boolean {
    waiting = undefined;
    if (options.editor.isPending.value) return false;
    const page = options.page.value;
    const pointer = page ? specPointerFor(page, message.path) : undefined;
    if (!pointer) return false;
    selection.value = pointer;
    const isLaidOut = options.onOpen?.() ?? false;
    if (!message.text) return false;
    if (!isLaidOut) {
      startText(pointer, message.text);
      return false;
    }
    const { path } = message;
    waiting = { pointer, path, text: message.text, block: rectOf(path) };
    return true;
  }

  function laidOut(): void {
    const current = waiting;
    waiting = undefined;
    const now = current && rectOf(current.path);
    if (!current || !now || selection.value !== current.pointer) return;
    const before = current.block ?? now;
    startText(current.pointer, current.text, {
      x: now.x - before.x,
      y: now.y - before.y,
    });
  }

  function commitText(value: string): void {
    const current = text.value;
    text.value = undefined;
    if (!current || value === current.value) return;
    edit({
      kind: "setText",
      pointer: current.pointer,
      key: current.key,
      value,
    });
  }

  return { text, openBlock, laidOut, commitText };
}

function positionOf(
  current: MockupSpecDocument | undefined,
  pointer: string | undefined,
): { index: number; count: number } | undefined {
  const address = pointer && parseNodePointer(pointer);
  const page = address && current?.pages[address.page];
  if (!address || !page) return undefined;
  const siblings = siblingsAt(page, address.steps) ?? [];
  return { index: address.steps.at(-1) ?? 0, count: siblings.length };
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
    if (!selectedNode.value) selection.value = undefined;
    const address = selection.value && parseNodePointer(selection.value);
    if (address && !drawsSpecPage(options, address.page)) {
      selection.value = undefined;
    }
  });
  watch(
    options.editor.adoption,
    (adopted) => {
      text.value = undefined;
      const pointer = selection.value;
      if (!adopted || !pointer) return;
      if (!isSameNode(adopted, pointer)) {
        selection.value = followedPointer(adopted, pointer);
      }
    },
    { flush: "sync" },
  );
}

/** The actions on the selected block: move it, select its neighbour, duplicate it, remove it. */
function useNodeActions(
  core: EditingCore,
  position: ComputedRef<{ index: number; count: number } | undefined>,
) {
  const { selection, edit } = core;

  function moveBy(delta: number): void {
    const from = selection.value;
    const at = position.value;
    const index = at && at.index + delta;
    const parent = from ? parentPointer(from) : undefined;
    if (!from || !at || index === undefined || parent === undefined) return;
    if (index < 0 || index >= at.count) return;
    edit({ kind: "moveNode", from, parent, index });
  }

  function selectSibling(delta: number): void {
    const address = selection.value && parseNodePointer(selection.value);
    const at = position.value;
    if (!address || !at) return;
    const index = at.index + delta;
    if (index < 0 || index >= at.count) return;
    const steps = [...address.steps.slice(0, -1), index];
    selection.value = nodePointer({ ...address, steps });
  }

  return {
    moveBy,
    selectSibling,
    canMoveUp: computed(() => (position.value?.index ?? 0) > 0),
    canMoveDown: computed(() => {
      const at = position.value;
      return !!at && at.index < at.count - 1;
    }),
    duplicate: () => {
      if (selection.value) {
        edit({ kind: "duplicateNode", pointer: selection.value });
      }
    },
    remove: () => {
      if (selection.value) {
        edit({ kind: "removeNode", pointer: selection.value });
      }
    },
  };
}

/** Wires edit mode: every action becomes one reducer edit, whose result picks the selection. */
export function useMockupEditing(options: EditingOptions): MockupEditing {
  const { editor, catalog } = options;
  const selection = options.selection ?? ref<string>();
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
  const dragging = useDragging(core, rects);
  const { drag, drop, dragOver, dropAt } = dragging;
  const layers = useLayerDragging(core);
  const { text, openBlock, laidOut, commitText } = useInlineText(core, rects);
  const position = computed(() => positionOf(spec.value, selection.value));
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
      selection.value = undefined;
      return;
    }
    selection.value = result.select;
  }

  function selectPath(layoutPath: string, item?: BlockItemAddress): void {
    if (editor.isPending.value) return;
    const page = options.page.value;
    selection.value = page ? specPointerFor(page, layoutPath) : undefined;
    layout.selectItem(item);
  }

  function newNode(type: string): MockupNewBlock {
    const block = catalog.byType.value.get(type);
    const page = spec.value?.pages[options.pageIndex.value];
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

  const placement = usePlacing(core, dragging, addBlock);
  const nodeActions = useNodeActions(core, position);

  return {
    selection,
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
      edit({ kind: "replaceNode", pointer, ...newNode(type) }),
    dragOver,
    dropAt,
    openBlock,
    commitText,
  };
}
