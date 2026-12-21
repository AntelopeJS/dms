import { computed, type Ref } from "vue";
import type { MockupEdit } from "../../utils/mockupEdit";
import {
  nodePointer,
  parentPointer,
  parseNodePointer,
  siblingsAt,
  type MockupSpecDocument,
} from "../../utils/mockupSpec";
import type { MockupSpecEditor } from "./useMockupSpec";

interface NodeActionsCore {
  spec: MockupSpecEditor["spec"];
  selection: Ref<string | undefined>;
  edit: (next: MockupEdit) => void;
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

/** The actions on the selected block: move it, select its neighbour, duplicate it, remove it. */
export function useMockupNodeActions(core: NodeActionsCore) {
  const { spec, selection, edit } = core;
  const position = computed(() => positionOf(spec.value, selection.value));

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
