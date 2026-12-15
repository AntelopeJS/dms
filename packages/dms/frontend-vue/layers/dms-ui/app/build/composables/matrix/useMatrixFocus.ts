import { nextTick, ref } from "vue";
import { detach } from "../detach";
import { matrixKey } from "./matrixValues";
import type { MatrixCellAddress } from "./matrixNavigation";

/**
 * Where the keyboard is in a Matrix: the one cell that takes the Tab key
 * (the roving tabindex), and the one whose editor is open. Each cell
 * registers its element so the focus can follow a move.
 */
export function useMatrixFocus() {
  const active = ref<MatrixCellAddress | null>(null);
  const editing = ref<MatrixCellAddress | null>(null);
  const elements = new Map<string, HTMLElement>();

  const isAt = (
    address: MatrixCellAddress | null,
    rowId: string,
    columnId: string,
  ) => address?.rowId === rowId && address.columnId === columnId;

  return {
    active,
    editing,
    isActive: (rowId: string, columnId: string) =>
      isAt(active.value, rowId, columnId),
    isEditing: (rowId: string, columnId: string) =>
      isAt(editing.value, rowId, columnId),
    register(rowId: string, columnId: string, element: HTMLElement | null) {
      const key = matrixKey(rowId, columnId);
      if (element) elements.set(key, element);
      else elements.delete(key);
    },
    /** Moves the Tab stop to `address` and the keyboard to its cell, once it is drawn. */
    focusCell(address: MatrixCellAddress) {
      active.value = address;
      detach(
        nextTick(() => {
          const element = elements.get(
            matrixKey(address.rowId, address.columnId),
          );
          element?.scrollIntoView({ block: "nearest", inline: "nearest" });
          element?.focus();
        }),
      );
    },
  };
}

export type MatrixFocus = ReturnType<typeof useMatrixFocus>;
