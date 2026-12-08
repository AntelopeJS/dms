import {
  DRAWERS,
  type DrawerLayout,
  type DrawerSide,
  useDrawerLayout,
} from "./useDrawerLayout";

/** A side panel of the viewer: the block catalog, layers and pages on the left, the inspector or the history on the right. */
export type MockupPanelSide = DrawerSide;

/** The viewer's side panels: the layout of each drawer, and the actions that fold or open them. */
export interface MockupPanels {
  layouts: Record<MockupPanelSide, DrawerLayout>;
  toggle: (side: MockupPanelSide) => void;
  /** Opens the panel when it is folded, and leaves it open otherwise. */
  reveal: (side: MockupPanelSide) => void;
}

/** The viewer's side panels, each folded or open and as wide as this browser last left it, for every mockup. */
export function useMockupPanels(): MockupPanels {
  const layouts = {
    left: useDrawerLayout(DRAWERS.pagesLeft),
    right: useDrawerLayout(DRAWERS.pagesRight),
  };
  return {
    layouts,
    toggle: (side) => layouts[side].toggle(),
    reveal(side) {
      layouts[side].collapsed.value = false;
    },
  };
}
