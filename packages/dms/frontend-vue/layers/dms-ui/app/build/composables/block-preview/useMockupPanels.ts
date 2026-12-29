import { computed, type Ref } from "vue";
import {
  DRAWERS,
  type DrawerLayout,
  type DrawerSide,
  useDrawerLayout,
} from "./useDrawerLayout";

/** The viewer's side panels: the layout of each drawer, and the actions that fold or open them. */
export interface MockupPanels {
  layouts: Record<DrawerSide, DrawerLayout>;
  /** The edge of either panel is being dragged. */
  isResizing: Readonly<Ref<boolean>>;
  toggle: (side: DrawerSide) => void;
  /** Opens the panel when it is folded, and leaves it open otherwise. */
  reveal: (side: DrawerSide) => void;
}

/** The viewer's side panels, each folded or open and as wide as this browser last left it, for every mockup. */
export function useMockupPanels(): MockupPanels {
  const layouts = {
    left: useDrawerLayout(DRAWERS.pagesLeft),
    right: useDrawerLayout(DRAWERS.pagesRight),
  };
  return {
    layouts,
    isResizing: computed(
      () => layouts.left.isDragging.value || layouts.right.isDragging.value,
    ),
    toggle: (side) => layouts[side].toggle(),
    reveal(side) {
      layouts[side].collapsed.value = false;
    },
  };
}
