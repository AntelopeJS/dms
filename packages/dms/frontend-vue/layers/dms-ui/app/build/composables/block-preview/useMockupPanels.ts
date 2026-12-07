import { ref, type Ref } from "vue";

/** A side panel of the viewer: the block catalog, layers and pages on the left, the inspector on the right. */
export type MockupPanelSide = "left" | "right";

export type MockupPanelsOpen = Record<MockupPanelSide, boolean>;

/** The viewer's side panels: which are open, and the actions that open or close them. */
export interface MockupPanels {
  open: Readonly<Ref<MockupPanelsOpen>>;
  toggle: (side: MockupPanelSide) => void;
  /** Opens the panel when it is closed, and leaves it open otherwise. */
  reveal: (side: MockupPanelSide) => void;
  /** Closes the panel when it is open, and leaves it closed otherwise. */
  close: (side: MockupPanelSide) => void;
}

/** Which side panels of the viewer are open: both on every load, nothing is remembered between visits. */
export function useMockupPanels(): MockupPanels {
  const open = ref<MockupPanelsOpen>({ left: true, right: true });

  function toggle(side: MockupPanelSide): void {
    open.value = { ...open.value, [side]: !open.value[side] };
  }

  function reveal(side: MockupPanelSide): void {
    if (!open.value[side]) toggle(side);
  }

  function close(side: MockupPanelSide): void {
    if (open.value[side]) toggle(side);
  }

  return { open, toggle, reveal, close };
}
