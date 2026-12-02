import { computed, ref, shallowRef, watch, type Ref } from "vue";
import type { PreviewRect } from "../../utils/blockPreviewMessages";
import {
  isArrowKey,
  walk,
  type ArrowKey,
  type CanvasSpot,
} from "../../utils/componentsCanvasWalk";
import { cardById, type CardFrame } from "../../utils/designComposition";
import {
  framesBounds,
  outsideView,
  OVERVIEW_ZOOM,
} from "../../utils/mockupOverview";
import { isFieldKey } from "../../utils/mockupShortcuts";
import { atomKey } from "../../utils/designComponents";
import {
  findReach,
  rectIn,
  type CanvasReach,
  type ReachTest,
} from "./componentsReach";
import {
  hasCells,
  type ComponentsCanvas,
  type ComponentsSelection,
} from "./useComponentsCanvas";

const cellOf = (selection: ComponentsSelection | undefined) =>
  selection?.variant && selection.state
    ? `${atomKey(selection.variant.atom, selection.variant.variant)}:${selection.state}`
    : undefined;

/**
 * What a selection's fit shows in the world: its card, else the row of its
 * variant, or the line of a figure across its card, so a figure the size of
 * a badge never zooms its card past the canvas.
 */
function fitTarget(
  selection: ComponentsSelection,
  world: HTMLElement,
): PreviewRect | undefined {
  const card = world.querySelector<HTMLElement>(
    `[data-dms-component-card="${selection.card}"]`,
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
 * the cards and their cells with the arrows, goes into a card with Enter and
 * back up with Escape, and finds what a hovered "Apply to" choice would
 * change, how much of it is off screen, and fits it on demand. The selection
 * is the variant's row: the cell, its state, is shown only while the
 * keyboard walks the cells.
 */
export function useComponentsFocus(options: {
  canvas: ComponentsCanvas;
  world: Readonly<Ref<HTMLElement | null>>;
  reach: Readonly<Ref<ReachTest | undefined>>;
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
      if (!canvas.frames.value.some((frame) => frame.id === selection.card)) {
        return;
      }
      const target = fitTarget(selection, root);
      if (!target) return;
      const maxZoom = selection.state ? OVERVIEW_ZOOM.max : 1;
      if (canvas.fit(target, maxZoom)) {
        canvas.owed.value = undefined;
      }
    },
    { flush: "post", immediate: true },
  );

  const { isKeyboard, onKey } = keyboardSelection(
    canvas,
    canvasKeys(canvas, cellsOf),
  );

  const reached = shallowRef<CanvasReach>();
  watch(
    options.reach,
    (test) => {
      const root = world.value;
      reached.value = test && root ? findReach(root, test) : undefined;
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

/**
 * The canvas's keys, and whether the keyboard made the selection: a click,
 * a tile or a landing selects the row alone, so only the keyboard shows the
 * cell it is on.
 */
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

/**
 * The canvas's own keys, as one handler that says whether it took the key:
 * the arrows walk the cells of an atom card and the cards, Enter goes into a
 * card on the variant it tunes, Escape or Shift+Enter climbs to the card,
 * then lets it go and fits the whole canvas.
 */
function canvasKeys(
  canvas: ComponentsCanvas,
  cellsOf: (card: string) => CardFrame[],
): (event: KeyboardEvent) => boolean {
  function selectSpot(spot: CanvasSpot): void {
    const [atom, variant, state] = spot.cell?.split(":") ?? [];
    const family = cardById(spot.card)?.family;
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
      from: selection && { card: selection.card, cell: cellOf(selection) },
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

  function enter(): void {
    const selection = canvas.selected.value;
    const card = selection && cardById(selection.card);
    if (!selection || !hasCells(card)) return;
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
    const selection = canvas.selected.value;
    const isClimb =
      event.key === "Escape" || (event.key === "Enter" && event.shiftKey);
    if (isClimb && selection) climb();
    else if (event.key === "Enter" && selection && !selection.state) enter();
    else if (isArrowKey(event.key) && !event.shiftKey && !event.altKey) {
      step(event.key);
    } else return false;
    event.preventDefault();
    return true;
  }

  return onKey;
}
