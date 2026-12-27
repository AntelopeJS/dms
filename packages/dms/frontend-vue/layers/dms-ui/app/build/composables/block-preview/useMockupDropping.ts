import {
  computed,
  ref,
  type ComputedRef,
  type Ref,
  type ShallowRef,
} from "vue";
import type { PreviewBlockRect } from "../../utils/blockPreviewMessages";
import type { MockupPageState } from "../../utils/mockup";
import type { MockupNewBlock } from "../../utils/mockupCatalog";
import {
  dropEdit,
  dropTarget,
  type MockupDrag,
  type MockupDropTarget,
} from "../../utils/mockupDrop";
import type { MockupEdit } from "../../utils/mockupEdit";
import { followNode } from "./mockupAdoptedPointer";
import type { MockupCatalog } from "./useMockupCatalog";
import type { MockupSpecEditor } from "./useMockupSpec";

interface DroppingCore {
  options: {
    editor: Pick<MockupSpecEditor, "adoption">;
    /** The open page as compiled: its layout paths. */
    page: ComputedRef<MockupPageState | undefined>;
    /** The open page's index in the spec. */
    pageIndex: ComputedRef<number>;
  };
  catalog: MockupCatalog;
  spec: MockupSpecEditor["spec"];
  selection: Ref<string | undefined>;
  edit: (next: MockupEdit) => void;
  newNode: (type: string) => MockupNewBlock;
  pageId: () => string | undefined;
}

/** A block armed from the catalog, waiting for a click on the page to drop it. */
export interface MockupPlacing {
  type: string;
  /** The block's name in the catalog, shown beside the pointer. */
  name: string;
}

/** A drag over the page, from the catalog or of a block: where it would land follows the pointer, a release lands it. */
export function useMockupDragging(
  core: DroppingCore,
  rects: ShallowRef<PreviewBlockRect[]>,
) {
  const { options, catalog, spec, edit, newNode, pageId } = core;
  const drag = ref<MockupDrag>();
  const drop = ref<MockupDropTarget>();
  const dragged = computed({
    get: () => (drag.value?.kind === "move" ? drag.value.pointer : undefined),
    set: (pointer) => {
      if (drag.value?.kind !== "move") return;
      drag.value =
        pointer === undefined ? undefined : { ...drag.value, pointer };
    },
  });
  followNode(options.editor.adoption, dragged);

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
export function useMockupPlacing(
  core: DroppingCore,
  dragging: ReturnType<typeof useMockupDragging>,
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
