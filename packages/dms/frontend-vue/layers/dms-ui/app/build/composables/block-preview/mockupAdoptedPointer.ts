import { nodeAt, pointersOfId } from "../../utils/mockupSpec";
import type { MockupAdoption } from "./useMockupSpec";

/**
 * Where the node at `pointer` before an outside change is after it, when it
 * has an id no other node carries: undefined once it is gone.
 */
export function followedPointer(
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
export function isSameNode(adopted: MockupAdoption, pointer: string): boolean {
  const before = adopted.previous && nodeAt(adopted.previous, pointer);
  const after = nodeAt(adopted.next, pointer);
  if (!before || !after || before.type !== after.type) return false;
  return before.id === undefined || after.id === undefined
    ? JSON.stringify(before) === JSON.stringify(after)
    : before.id === after.id;
}
