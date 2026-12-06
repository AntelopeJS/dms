import { ref, type Ref } from "vue";
import type { MockupNewBlock } from "../../utils/mockupCatalog";
import {
  dropEdit,
  layerDrop,
  type MockupLayerDrop,
} from "../../utils/mockupDrop";
import { editTargets, type MockupEdit } from "../../utils/mockupEdit";
import { nodeAt, type MockupSpecDocument } from "../../utils/mockupSpec";
import type { MockupCatalog } from "./useMockupCatalog";

interface LayerDraggingCore {
  options: {
    /** Whether another viewer holds the block at a pointer. */
    isHeld?: (pointer: string) => boolean;
  };
  catalog: MockupCatalog;
  spec: Ref<MockupSpecDocument | undefined>;
  edit: (next: MockupEdit) => void;
  newNode: (type: string) => MockupNewBlock;
  pageId: () => string | undefined;
}

/** The Layers tab's drag, as the panel drives it. */
export interface LayerDragging {
  /** The pointer of the node being dragged; none while none is. */
  drag: Ref<string | undefined>;
  /** Where the dragged node would land now, and the row that shows it. */
  drop: Ref<MockupLayerDrop | undefined>;
  /** Starts dragging the node at `pointer`. */
  start: (pointer: string) => void;
  /** Follows the pointer over the row `over`, `fraction` of the way down it. */
  over: (over: string, fraction: number) => void;
  /** Forgets where the drag would land: the pointer left the list. */
  leave: () => void;
  /** Moves the dragged node where it would land, and ends the drag. */
  land: () => void;
  /** Ends the drag, dropped or not. */
  end: () => void;
}

/** The Layers tab's drag: a node of the page dragged onto a row moves beside or into it through the same edit as the canvas's. */
export function useLayerDragging(core: LayerDraggingCore): LayerDragging {
  const { options, catalog, spec, edit, newNode, pageId } = core;
  const layerDrag = ref<string>();
  const landing = ref<MockupLayerDrop>();

  function moveEdit(from: string, target: MockupLayerDrop): MockupEdit {
    const type = (spec.value && nodeAt(spec.value, from)?.type) ?? "";
    return dropEdit(
      { kind: "move", pointer: from, type },
      target,
      pageId() ?? "",
      () => newNode(type),
    );
  }

  function startLayerDrag(pointer: string): void {
    layerDrag.value = pointer;
    landing.value = undefined;
  }

  function dragOverLayer(over: string, fraction: number): void {
    const from = layerDrag.value;
    const target =
      from && spec.value
        ? layerDrop(spec.value, catalog.byType.value, from, over, fraction)
        : undefined;
    const isHeld =
      from &&
      target &&
      editTargets(moveEdit(from, target)).some((pointer) =>
        options.isHeld?.(pointer),
      );
    landing.value = isHeld ? undefined : target;
  }

  function endLayerDrag(): void {
    layerDrag.value = undefined;
    landing.value = undefined;
  }

  function dropOnLayer(): void {
    const from = layerDrag.value;
    const target = landing.value;
    endLayerDrag();
    if (from && target) edit(moveEdit(from, target));
  }

  return {
    drag: layerDrag,
    drop: landing,
    start: startLayerDrag,
    over: dragOverLayer,
    leave: () => {
      landing.value = undefined;
    },
    land: dropOnLayer,
    end: endLayerDrag,
  };
}
