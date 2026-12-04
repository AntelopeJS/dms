import {
  computed,
  ref,
  shallowRef,
  watch,
  type ComputedRef,
  type Ref,
  type ShallowRef,
} from "vue";
import { isString } from "../../../../../dms-core/app/utils/type-check";
import type {
  PreviewBlockRect,
  PreviewFont,
  PreviewRect,
  PreviewTextMessage,
} from "../../utils/blockPreviewMessages";
import {
  layoutPathFor,
  specPointerFor,
  type MockupPageState,
} from "../../utils/mockup";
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
  /** The open page's blocks as the Layers panel lists them; none without a spec. */
  rows: ComputedRef<MockupOutlineRow[]>;
  rects: ShallowRef<PreviewBlockRect[]>;
  drag: Ref<MockupDrag | undefined>;
  /** The block armed for a click on the page; none while nothing is. */
  placing: Ref<MockupPlacing | undefined>;
  /** Where a drag, or the armed block, would land now. */
  drop: Ref<MockupDropTarget | undefined>;
  text: Ref<MockupInlineText | undefined>;
  /** Where the selected block is drawn; undefined until the preview draws the edited spec. */
  selected: ComputedRef<{ rect: PreviewRect; label: string } | undefined>;
  canMoveUp: ComputedRef<boolean>;
  canMoveDown: ComputedRef<boolean>;
  edit: (edit: MockupEdit, coalesceKey?: string) => void;
  /** Takes the boxes the preview reports for the state it draws now. */
  setLayout: (blocks: PreviewBlockRect[]) => void;
  /** Marks the drawn boxes stale until the next state: after an undo or a redo. */
  markMoved: () => void;
  /** Trusts the drawn boxes again: a write that changes nothing on screen. */
  settle: () => void;
  selectPath: (layoutPath: string) => void;
  moveBy: (delta: number) => void;
  /** Starts dragging the selected block, which a drop moves. */
  dragSelection: () => void;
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
  openText: (message: PreviewTextMessage) => void;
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

function useInlineText(core: EditingCore) {
  const { options, spec, selection, edit } = core;
  const text = ref<MockupInlineText>();

  function openText(message: PreviewTextMessage): void {
    if (options.editor.isPending.value) return;
    const page = options.page.value;
    const pointer = page ? specPointerFor(page, message.path) : undefined;
    const node =
      spec.value && pointer ? nodeAt(spec.value, pointer) : undefined;
    const wanted = message.text.trim();
    const key = Object.entries(node?.options ?? {}).find(
      ([, value]) => isString(value) && value.trim() === wanted,
    )?.[0];
    if (!pointer) return;
    selection.value = pointer;
    if (key === undefined) return;
    text.value = {
      pointer,
      key,
      value: message.text,
      rect: message.rect,
      font: message.font,
    };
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

  return { text, openText, commitText };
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

function selectedBlock(
  core: EditingCore,
  rects: ShallowRef<PreviewBlockRect[]>,
  selectedNode: ComputedRef<MockupSpecNode | undefined>,
  movedAt: Ref<number | undefined>,
): { rect: PreviewRect; label: string } | undefined {
  if (movedAt.value !== undefined) return undefined;
  const page = core.options.page.value;
  const path =
    page && core.selection.value
      ? layoutPathFor(page, core.selection.value)
      : undefined;
  const rect = rects.value.find((block) => block.path === path)?.rect;
  const node = selectedNode.value;
  if (!rect || !node) return undefined;
  return { rect, label: node.type ?? node.componentName ?? "" };
}

/** The drag that moves the block at `pointer`, labelled `label`: none without a selection. */
function selectionDrag(
  pointer: string | undefined,
  label: string | undefined,
): MockupDrag | undefined {
  return pointer ? { kind: "move", pointer, type: label ?? "" } : undefined;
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
  const rects = shallowRef<PreviewBlockRect[]>([]);
  const movedAt = ref<number>();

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
  const dragging = useDragging(core, rects);
  const { drag, drop, dragOver, dropAt } = dragging;
  const { text, openText, commitText } = useInlineText(core);
  const selectedNode = computed(() =>
    spec.value && selection.value
      ? nodeAt(spec.value, selection.value)
      : undefined,
  );
  const position = computed(() => positionOf(spec.value, selection.value));
  watchSelection(core, selectedNode, text);

  function markMoved(): void {
    movedAt.value = options.revision.value ?? -1;
  }

  function setLayout(blocks: PreviewBlockRect[]): void {
    rects.value = blocks;
    const drawn = options.revision.value ?? -1;
    if (movedAt.value !== undefined && drawn > movedAt.value) {
      movedAt.value = undefined;
    }
  }

  function edit(next: MockupEdit, coalesceKey?: string): void {
    if (editTargets(next).some((pointer) => options.isHeld?.(pointer))) return;
    const result = editor.apply(next, coalesceKey);
    if (!result || next.kind === "setTitle") return;
    if (next.kind !== "setOption" && next.kind !== "setText") markMoved();
    if (result.page !== undefined) {
      options.openPage(result.page);
      selection.value = undefined;
      return;
    }
    selection.value = result.select;
  }

  function selectPath(layoutPath: string): void {
    if (editor.isPending.value) return;
    const page = options.page.value;
    selection.value = page ? specPointerFor(page, layoutPath) : undefined;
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

  const selected = computed(() =>
    selectedBlock(core, rects, selectedNode, movedAt),
  );

  return {
    selection,
    dragSelection: () => {
      drag.value = selectionDrag(selection.value, selected.value?.label);
    },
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
    text,
    selected,
    edit,
    setLayout,
    markMoved,
    settle: () => (movedAt.value = undefined),
    selectPath,
    ...nodeActions,
    ...placement,
    replaceWith: (pointer, type) =>
      edit({ kind: "replaceNode", pointer, ...newNode(type) }),
    dragOver,
    dropAt,
    openText,
    commitText,
  };
}
