import { shallowRef } from "vue";
import type { PreviewNode } from "../../utils/blockPreview";
import type { MockupPageState } from "../../utils/mockup";
import type { MockupSpecDocument } from "../../utils/mockupSpec";
import { movedPointer } from "../../utils/mockupStamp";
import {
  CUSTOM_PAGE_SKETCH,
  withSketchStates,
  type MockupSketchStates,
} from "../../utils/mockupSketchStates";

/** The states the viewer draws its sketches in, which no spec holds. */
export interface MockupSketchStatesChoice {
  /** The state each sketch of the page `page` draws. */
  of: (page: string | undefined) => MockupSketchStates;
  /** Draws the sketch at `pointer` of the page `page` in its state `state`, or in its own `html` when undefined. */
  pick: (page: string, pointer: string, state: string | undefined) => void;
  /**
   * Moves each pick to where its sketch is in `to`, the spec that replaces
   * `from`, and drops the pick of a sketch that is gone. `isCompiled` says the
   * pages already draw `to`: a pick that moved then draws at once.
   */
  follow: (
    from: MockupSpecDocument,
    to: MockupSpecDocument,
    isCompiled: boolean,
  ) => void;
  /** The tree `page` draws, its live one with Real data on, each sketch in the state picked for it. */
  treeOf: (page: MockupPageState) => PreviewNode[];
}

const NONE: MockupSketchStates = new Map();

/**
 * The state each sketch draws while the viewer is open, picked in the
 * inspector; `onPick` runs after each pick, to draw it. Each page keeps its
 * picks when another page opens, and each pick follows its sketch when an
 * edit moves it.
 */
export function useMockupSketchStates(
  onPick: () => void,
): MockupSketchStatesChoice {
  const picked = shallowRef<ReadonlyMap<string, MockupSketchStates>>(new Map());
  const of = (page: string | undefined) =>
    (page === undefined ? undefined : picked.value.get(page)) ?? NONE;
  return {
    of,
    pick: (page, pointer, state) => {
      const states = new Map(of(page));
      if (state === undefined) states.delete(pointer);
      else states.set(pointer, state);
      picked.value = new Map(picked.value).set(page, states);
      onPick();
    },
    follow: (from, to, isCompiled) => {
      let hasMoved = false;
      const next = new Map<string, MockupSketchStates>();
      for (const [page, states] of picked.value) {
        const moved = new Map<string, string>();
        for (const [pointer, state] of states) {
          const at =
            pointer === CUSTOM_PAGE_SKETCH
              ? pointer
              : movedPointer(from, to, pointer);
          if (at !== pointer) hasMoved = true;
          if (at !== undefined) moved.set(at, state);
        }
        next.set(page, moved);
      }
      if (!hasMoved) return;
      picked.value = next;
      if (isCompiled) onPick();
    },
    treeOf: (page) => withSketchStates(page, page.tree, of(page.id)),
  };
}
