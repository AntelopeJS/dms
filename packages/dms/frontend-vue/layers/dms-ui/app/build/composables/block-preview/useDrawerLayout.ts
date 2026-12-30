import { computed, onMounted, ref, type Ref, watch } from "vue";
import { clampSize, type ResizeStorage } from "../containers/useResizableSize";
import {
  readLocalStorage,
  writeLocalStorage,
} from "../../utils/browserStorage";

/** The side of the editor a drawer sits on, which its resize edge faces away from. */
export type DrawerSide = "left" | "right";

/** A drawer's width bounds and the width it starts at, in pixels. */
export interface DrawerBounds {
  min: number;
  max: number;
  initial: number;
}

const NARROW: DrawerBounds = { min: 220, max: 360, initial: 256 };
const WIDE: DrawerBounds = { min: 280, max: 480, initial: 320 };

/** Where a drawer keeps its layout, and how wide it may be. */
export interface DrawerSpec {
  key: string;
  bounds: DrawerBounds;
}

/**
 * Every drawer of the mockup editor: the `localStorage` key its width
 * (`<key>-width`) and its fold (`<key>-folded`) are kept under, and its width
 * bounds.
 */
export const DRAWERS = {
  componentsInspector: { key: "dms-components-inspector", bounds: WIDE },
  designInspector: { key: "dms-design-inspector", bounds: WIDE },
  pagesLeft: { key: "dms-mockup-left-panel", bounds: NARROW },
  pagesRight: { key: "dms-mockup-right-panel", bounds: WIDE },
} as const satisfies Record<string, DrawerSpec>;

/** A drawer's width and fold, as this browser keeps them for every mockup. */
export interface DrawerLayout {
  /** Folded to its rail. */
  collapsed: Ref<boolean>;
  /** Folds the drawer when it is open, opens it when it is folded. */
  toggle: () => void;
  width: Readonly<Ref<number>>;
  /** Its edge is being dragged: from the first move of a drag to its end. */
  isDragging: Readonly<Ref<boolean>>;
  bounds: DrawerBounds;
  /** Shared live width while dragging, read by {@link useResizableSize}. */
  liveSize: Ref<number | null>;
  /** Width persistence used by {@link useResizableSize}. */
  storage: ResizeStorage;
}

/**
 * The width and fold of one drawer, open at its initial width at first. Both
 * are kept in this browser for every mockup and read once mounted, so the
 * server render and the hydrating browser draw the same drawer. A value that
 * cannot be read leaves the default.
 */
export function useDrawerLayout({ key, bounds }: DrawerSpec): DrawerLayout {
  const widthKey = `${key}-width`;
  const foldKey = `${key}-folded`;
  const resizeBounds = {
    minSize: bounds.min,
    maxSize: bounds.max,
    defaultSize: bounds.initial,
  };
  const collapsed = ref(false);
  const storedWidth = ref<number>();
  const liveSize = ref<number | null>(null);
  const width = computed(() =>
    liveSize.value !== null
      ? liveSize.value
      : clampSize(storedWidth.value ?? bounds.initial, resizeBounds),
  );
  const storage: ResizeStorage = {
    read: () => storedWidth.value,
    write(next) {
      storedWidth.value = next;
      if (next !== undefined) writeLocalStorage(widthKey, String(next));
    },
  };
  onMounted(() => {
    collapsed.value = readLocalStorage(foldKey) === "true";
    const stored = Number(readLocalStorage(widthKey));
    if (stored) storedWidth.value = clampSize(stored, resizeBounds);
    watch(collapsed, (isCollapsed) =>
      writeLocalStorage(foldKey, String(isCollapsed)),
    );
  });
  return {
    collapsed,
    width,
    isDragging: computed(() => liveSize.value !== null),
    bounds,
    liveSize,
    storage,
    toggle() {
      collapsed.value = !collapsed.value;
    },
  };
}
