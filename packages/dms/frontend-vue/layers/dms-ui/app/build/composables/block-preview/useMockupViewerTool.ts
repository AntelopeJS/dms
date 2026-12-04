import { computed, ref, watch, type Ref } from "vue";
import { useEventListener } from "@vueuse/core";
import { isFieldKey } from "../../utils/mockupShortcuts";

/** The toolbar's tools a left click on the canvas uses: Select picks and edits, Hand drags the view. The Comment tool is the pins' own `isPlacing`. */
export type MockupViewerTool = "pointer" | "hand";

interface ViewerToolOptions {
  /** Whether the Comment tool is armed: arming it puts the tool back to Select, and choosing a tool disarms it. */
  isPlacing: Ref<boolean>;
  /** Whether holding Space turns the Hand on: on the Overview alone, since Space scrolls an open page down, and never under the DB explorer. */
  isActive: Readonly<Ref<boolean>>;
}

/** A drag of the Hand on a scroll container, where the pointer was last. */
interface ScrollDrag {
  pointerId: number;
  x: number;
  y: number;
}

/** Whether a key pressed on `target` is a button's or a link's own, which Space presses. */
function isControlKey(target: EventTarget | null): boolean {
  return (
    target instanceof Element && target.closest("button, a[href]") !== null
  );
}

/**
 * The viewer's tool, one for the Overview and the page, kept when the canvas
 * switches between them. Select, Hand and Comment are one exclusive set.
 * On the Overview, holding Space outside a field, a button or a link turns
 * the Hand on while it is held, whatever the tool. On the page, the Hand's left drag scrolls the canvas through
 * `canvasBindings`, bound on the scroll container; the Overview pans its camera
 * itself, reading `isHand`.
 */
export function useMockupViewerTool(options: ViewerToolOptions) {
  const tool = ref<MockupViewerTool>("pointer");
  const isSpaceHeld = ref(false);
  const drag = ref<ScrollDrag>();
  const isHand = computed(() => tool.value === "hand" || isSpaceHeld.value);

  watch(options.isPlacing, (isArmed) => {
    if (isArmed) tool.value = "pointer";
  });

  watch(options.isActive, (isActive) => {
    if (!isActive) isSpaceHeld.value = false;
  });

  function onSpace(event: KeyboardEvent): void {
    if (event.code !== "Space") return;
    const isRelease = event.type === "keyup";
    if (isRelease) isSpaceHeld.value = false;
    if (!options.isActive.value) return;
    if (isFieldKey(event.target) || isControlKey(event.target)) return;
    event.preventDefault();
    isSpaceHeld.value = !isRelease;
  }

  useEventListener(window, "keydown", onSpace);
  useEventListener(window, "keyup", onSpace);
  useEventListener(window, "blur", () => (isSpaceHeld.value = false));

  const scrollDrag = {
    down: (event: PointerEvent): void => {
      if (!isHand.value || event.button !== 0) return;
      if (!(event.currentTarget instanceof HTMLElement)) return;
      event.preventDefault();
      event.currentTarget.focus({ preventScroll: true });
      event.currentTarget.setPointerCapture?.(event.pointerId);
      drag.value = {
        pointerId: event.pointerId,
        x: event.clientX,
        y: event.clientY,
      };
    },
    move: (event: PointerEvent): void => {
      const from = drag.value;
      if (!from || from.pointerId !== event.pointerId) return;
      if (!(event.currentTarget instanceof HTMLElement)) return;
      event.currentTarget.scrollLeft -= event.clientX - from.x;
      event.currentTarget.scrollTop -= event.clientY - from.y;
      drag.value = { ...from, x: event.clientX, y: event.clientY };
    },
    up: (event: PointerEvent): void => {
      if (drag.value?.pointerId === event.pointerId) drag.value = undefined;
    },
  };

  return {
    tool,
    isSpaceHeld,
    /** Whether a left drag pans: the Hand is chosen, or Space is held. */
    isHand,
    /** Chooses Select or Hand, which disarms the Comment tool. */
    choose(next: MockupViewerTool): void {
      tool.value = next;
      options.isPlacing.value = false;
    },
    /** The cursor and the pointer handlers to bind on the scroll container the Hand drags. */
    canvasBindings: computed(() => {
      const cursor = drag.value ? "cursor-grabbing select-none" : "cursor-grab";
      return {
        class: isHand.value ? cursor : undefined,
        onPointerdown: scrollDrag.down,
        onPointermove: scrollDrag.move,
        onPointerup: scrollDrag.up,
        onPointercancel: scrollDrag.up,
      };
    }),
  };
}
