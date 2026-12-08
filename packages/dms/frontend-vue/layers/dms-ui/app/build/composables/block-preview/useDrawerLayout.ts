import { type InjectionKey, onMounted, ref, type Ref, watch } from "vue";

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
  componentsOutline: { key: "dms-components-outline", bounds: NARROW },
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
  /** Sets the width within {@link bounds}; `isFinal` keeps it, as at the end of a drag. */
  resize: (width: number, isFinal: boolean) => void;
}

/** What a drawer hands the buttons inside it: its side, whether it is folded, and the fold toggle that moves the focus along. */
export interface DrawerContext {
  side: DrawerSide;
  collapsed: Readonly<Ref<boolean>>;
  toggle: () => void;
}

export const DRAWER_CONTEXT: InjectionKey<DrawerContext> = Symbol("dms-drawer");

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    return;
  }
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
  const clamp = (width: number) =>
    Math.round(Math.max(bounds.min, Math.min(bounds.max, width)));
  const collapsed = ref(false);
  const width = ref(bounds.initial);
  const isDragging = ref(false);
  onMounted(() => {
    collapsed.value = read(foldKey) === "true";
    const stored = Number(read(widthKey));
    if (stored) width.value = clamp(stored);
    watch(collapsed, (isCollapsed) => write(foldKey, String(isCollapsed)));
  });
  return {
    collapsed,
    width,
    isDragging,
    bounds,
    toggle() {
      collapsed.value = !collapsed.value;
    },
    resize(next, isFinal) {
      width.value = clamp(next);
      isDragging.value = !isFinal;
      if (isFinal) write(widthKey, String(width.value));
    },
  };
}
