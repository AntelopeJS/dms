import { computed, ref, shallowRef, watch, type Ref } from "vue";
import type { PreviewRect } from "../../utils/blockPreviewMessages";
import {
  isArrowKey,
  walk,
  type ArrowKey,
  type CanvasSpot,
} from "../../utils/componentsCanvasWalk";
import type { AtomMark } from "../../atoms/marker";
import {
  compositionOfCard,
  type CardFrame,
} from "../../utils/designComposition";
import { CANVAS_ZOOM } from "../../../components/flow-canvas/canvasCamera";
import {
  isControlKey,
  isFieldKey,
} from "../../../components/flow-canvas/canvasKeys";
import { framesBounds, outsideView } from "../../utils/mockupOverview";
import { atomKey } from "../../utils/atomKey";
import {
  findReach,
  rectIn,
  type CanvasReach,
  type ReachTest,
} from "./componentsReach";
import {
  hasCells,
  selectionCard,
  selectionOfCard,
  type ComponentsCanvas,
  type ComponentsSelection,
} from "./useComponentsCanvas";

const cellOf = (selection: ComponentsSelection | undefined) =>
  selection?.variant && selection.state
    ? `${atomKey(selection.variant.atom, selection.variant.variant)}:${selection.state}`
    : undefined;

const isSampleKey = (target: EventTarget | null): boolean =>
  target instanceof Element &&
  target.closest("[data-dms-workshop-sample]") !== null;

function fitTarget(
  selection: ComponentsSelection,
  world: HTMLElement,
): PreviewRect | undefined {
  const card = world.querySelector<HTMLElement>(
    `[data-dms-component-card="${CSS.escape(selectionCard(selection))}"]`,
  );
  const { variant } = selection;
  if (!card) return undefined;
  const frame = rectIn(card, world);
  if (!variant || !selection.state) return frame;
  const key = atomKey(variant.atom, variant.variant);
  const row = card.querySelector<HTMLElement>(
    `[data-dms-workshop-row="${key}"]`,
  );
  if (row) return rectIn(row, world);
  const figure = card.querySelector<HTMLElement>(
    `[data-dms-design-variant="${key}"]`,
  );
  if (!figure) return frame;
  return { ...rectIn(figure, world), x: frame.x, width: frame.width };
}

/**
 * The Components canvas's focus: it measures the cards for the camera, pays
 * the fit each selection owes (a card up to 100%, a variant's row or a
 * figure's line up to the canvas's top zoom, clear of the toolbar), walks
 * the cards and their cells with the arrows, goes into an atom's card with
 * Enter and back up with Escape, opens Focus with Enter on any other card or
 * on a cell, and finds what a hovered "Apply to" choice would change, how
 * much of it is off screen, and fits it on demand. The selection is the
 * variant's row: the cell, its state, is shown only while the keyboard walks
 * the cells.
 */
export function useComponentsFocus(options: {
  canvas: ComponentsCanvas;
  world: Readonly<Ref<HTMLElement | null>>;
  reach: Readonly<Ref<ReachTest | undefined>>;
  /** The atom marks of a named composition, which its card is reached by. */
  marksOf: (composition: string) => readonly AtomMark[];
  /** Opens Focus on a canvas card. */
  open: (card: string) => void;
}) {
  const { canvas, world } = options;

  const cardElement = (id: string) =>
    world.value?.querySelector<HTMLElement>(
      `[data-dms-component-card="${id}"]`,
    ) ?? undefined;

  function measure(): void {
    const root = world.value;
    if (!root) return;
    const frames: CardFrame[] = [];
    for (const node of root.querySelectorAll<HTMLElement>(
      "[data-dms-component-card]",
    )) {
      frames.push({
        id: node.dataset.dmsComponentCard ?? "",
        rect: rectIn(node, root),
      });
    }
    canvas.place(frames);
  }

  function cellsOf(card: string): CardFrame[] {
    const root = world.value;
    const element = cardElement(card);
    if (!root || !element) return [];
    return [
      ...element.querySelectorAll<HTMLElement>("[data-dms-workshop-sample]"),
    ].map((node) => ({
      id: node.dataset.dmsWorkshopSample ?? "",
      rect: rectIn(node, root),
    }));
  }

  watch(
    [canvas.owed, canvas.frames, canvas.hasSize],
    () => {
      const selection = canvas.owed.value;
      const root = world.value;
      if (!selection || !root || !canvas.hasSize.value) return;
      const id = selectionCard(selection);
      if (!canvas.frames.value.some((frame) => frame.id === id)) {
        return;
      }
      const target = fitTarget(selection, root);
      if (!target) return;
      const maxZoom = selection.state ? CANVAS_ZOOM.max : 1;
      if (canvas.fit(target, maxZoom)) {
        canvas.owed.value = undefined;
      }
    },
    { flush: "post", immediate: true },
  );

  const { isKeyboard, onKey } = keyboardSelection(
    canvas,
    canvasKeys(canvas, cellsOf, options.open),
  );

  const reached = shallowRef<CanvasReach>();
  watch(
    options.reach,
    (test) => {
      const root = world.value;
      reached.value =
        test && root ? findReach(root, test, options.marksOf) : undefined;
    },
    { flush: "post" },
  );

  const offscreen = computed(() =>
    reached.value
      ? outsideView(reached.value.rects, canvas.camera.value, canvas.room())
      : 0,
  );

  function fitReach(): void {
    const cards = reached.value?.cards;
    const bounds = framesBounds(
      canvas.frames.value.filter((frame) => cards?.has(frame.id)),
    );
    if (bounds) canvas.fit(bounds, 1);
  }

  return {
    measure,
    onKey,
    reached,
    offscreen,
    fitReach,
    focusedCell: () =>
      isKeyboard.value ? cellOf(canvas.selected.value) : undefined,
  };
}

function keyboardSelection(
  canvas: ComponentsCanvas,
  keys: (event: KeyboardEvent) => boolean,
) {
  const isKeyboard = ref(false);
  let isKeying = false;
  watch(
    canvas.selected,
    () => {
      isKeyboard.value = isKeying;
    },
    { flush: "sync" },
  );
  return {
    isKeyboard,
    onKey: (event: KeyboardEvent): boolean => {
      isKeying = true;
      const took = keys(event);
      isKeying = false;
      return took;
    },
  };
}

function canvasKeys(
  canvas: ComponentsCanvas,
  cellsOf: (card: string) => CardFrame[],
  open: (card: string) => void,
): (event: KeyboardEvent) => boolean {
  function selectSpot(spot: CanvasSpot): void {
    if (compositionOfCard(spot.card) !== undefined) {
      canvas.select(selectionOfCard(spot.card));
      return;
    }
    const [atom, variant, state] = spot.cell?.split(":") ?? [];
    const family = canvas.cards.value.byId(spot.card)?.family;
    const sample = family?.variants.find(
      (entry) => entry.atom === atom && entry.variant === variant,
    );
    canvas.select({
      card: spot.card,
      variant: sample,
      state: sample && family?.states.find((entry) => entry === state),
    });
  }

  function step(key: ArrowKey): void {
    const selection = canvas.selected.value;
    const to = walk({
      cards: canvas.frames.value,
      cellsOf,
      from: selection && {
        card: selectionCard(selection),
        cell: cellOf(selection),
      },
      key,
    });
    if (to) selectSpot(to);
  }

  function climb(): void {
    const selection = canvas.selected.value;
    if (selection?.state) {
      canvas.select({ card: selection.card, variant: selection.variant });
      return;
    }
    canvas.select(undefined);
    canvas.fitAll();
  }

  function enter(selection: ComponentsSelection): void {
    const card = canvas.cards.value.byId(selection.card);
    if (selection.state || !hasCells(card)) {
      open(selectionCard(selection));
      return;
    }
    const variant = selection.variant ?? card?.family?.variants[0];
    canvas.select({
      card: selection.card,
      variant,
      state: card?.family?.states[0] ?? "rest",
    });
  }

  function onKey(event: KeyboardEvent): boolean {
    if (isFieldKey(event.target) || event.metaKey || event.ctrlKey) {
      return false;
    }
    if (
      event.key === "Enter" &&
      isControlKey(event.target) &&
      !isSampleKey(event.target)
    ) {
      return false;
    }
    const selection = canvas.selected.value;
    const isClimb =
      event.key === "Escape" || (event.key === "Enter" && event.shiftKey);
    if (isClimb && selection) climb();
    else if (event.key === "Enter" && selection) enter(selection);
    else if (isArrowKey(event.key) && !event.shiftKey && !event.altKey) {
      step(event.key);
    } else return false;
    event.preventDefault();
    return true;
  }

  return onKey;
}
