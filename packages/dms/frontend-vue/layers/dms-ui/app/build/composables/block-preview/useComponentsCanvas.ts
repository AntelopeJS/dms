import { computed, ref, shallowRef, watch, type Ref } from "vue";
import {
  compositionCardId,
  compositionOfCard,
  type CanvasCards,
  type CardFrame,
  type ComponentCard,
} from "../../utils/designComposition";
import type { OverviewFrame } from "../../utils/mockupOverview";
import { focusFit } from "../../utils/componentsFocus";
import type { RegistryVariant, SampleState } from "../../utils/designRegistry";
import type { AtomName } from "../../utils/atomKey";
import { COMPONENT_NAME_PATTERN } from "../../utils/mockupComponents";
import type { MockupMode } from "../../utils/mockupModes";
import type { ViewportRoom } from "../../utils/canvasRoom";
import {
  useCanvasCamera,
  type CanvasCamera,
  type MinimapCanvas,
} from "./useCanvasCamera";

const FIT_PADDING_PX = 72;

const FOCUS_PADDING_PX = 48;

/**
 * What is selected on the Components canvas: a card, for an atom the variant
 * the inspector tunes, and the state of that variant the focus is on, one
 * cell of the card; no state while the focus is on the card itself. For a
 * block card with several tabs, the tab it shows, by id. In the project's
 * compositions card, the named composition selected, by name.
 */
export interface ComponentsSelection {
  card: string;
  variant?: RegistryVariant;
  state?: SampleState;
  sample?: string;
  composition?: string;
}

/** The tabs of each block type's card, by type, in the order the card draws them: what `useComponentSamples` reads. */
export type ComponentTabs = ReadonlyMap<string, readonly { id: string }[]>;

/** The ids of the tabs of `card`, when it is a block's card that has any. */
function tabIdsOf(
  card: ComponentCard | undefined,
  tabs: ComponentTabs | undefined,
): readonly string[] {
  return card?.kind === "block"
    ? (tabs?.get(card.source) ?? []).map(({ id }) => id)
    : [];
}

/** The card that lists the project's named compositions. */
export const COMPOSITIONS_CARD = "compositions";

/** The canvas card a selection is on: a named composition's own card, or the card it names. */
export const selectionCard = (selection: ComponentsSelection): string =>
  selection.composition
    ? compositionCardId(selection.composition)
    : selection.card;

/** The selection of the canvas card `id`: a named composition's card selects that composition. */
export function selectionOfCard(id: string): ComponentsSelection {
  const composition = compositionOfCard(id);
  return composition === undefined
    ? { card: id }
    : { card: COMPOSITIONS_CARD, composition };
}

/** The camera of Focus, the Design system tab's second view: a canvas of its own, fitted to the node in focus and its links. */
export interface FocusCamera extends CanvasCamera {
  /** Whether Focus shows: the Design system tab is on screen and a node is in focus. */
  isOpen: Readonly<Ref<boolean>>;
  /** Records where Focus measured the node in focus and each column, as {@link focusFit} reads them. */
  place: (frames: readonly OverviewFrame[]) => void;
}

/** The size the design system's board is drawn at, in the world's own pixels. */
export interface BoardSize {
  width: number;
  height: number;
}

/**
 * The Design system tab's canvas: where its board and its cards sit, its
 * camera, and what is selected. The camera is over one world, the board's
 * frame first and then the cards', which `worldFrames` lists and the minimap
 * draws; `frames` is the cards' alone, which the keyboard walk, the links and
 * the fits to a card read.
 */
export interface ComponentsCanvas extends CanvasCamera {
  /** The cards the canvas draws, read from the block registry and the installed modules. */
  cards: Readonly<Ref<CanvasCards>>;
  /** Whether the Design system tab shows: the canvas stays mounted while another tab does. */
  isOpen: Readonly<Ref<boolean>>;
  /** Each card's frame, as the canvas measured it; never the board's. */
  frames: Readonly<Ref<readonly CardFrame[]>>;
  /** Records where the canvas measured each card. */
  place: (frames: readonly CardFrame[]) => void;
  /** The board's frame, at the world's origin; none while the board is not drawn. */
  board: Readonly<Ref<OverviewFrame | undefined>>;
  /** Records the size the board is drawn at, or that it is not drawn. */
  placeBoard: (size: BoardSize | undefined) => void;
  /** Every frame of the world: the board's, when it is drawn, then each card's. The camera fits them and the minimap draws them. */
  worldFrames: Readonly<Ref<readonly OverviewFrame[]>>;
  /** What the minimap reads of the canvas: its world's frames, its camera, its viewport's size and its pan. */
  minimap: MinimapCanvas;
  /** Whether the canvas has a size yet: a fit waits for it. */
  hasSize: Readonly<Ref<boolean>>;
  /** The tab each block card shows, by card, once one was picked: a card the selection leaves keeps it. A card with no entry shows its first. */
  shown: Readonly<Ref<ReadonlyMap<string, string>>>;
  /** The part of the canvas nothing floats over, measured now. */
  room: () => ViewportRoom;
  selected: Readonly<Ref<ComponentsSelection | undefined>>;
  /** The selection the camera still has to fit: the canvas measures it and eases there once it can. */
  owed: Ref<ComponentsSelection | undefined>;
  /** Selects a card, a variant of an atom and a cell of it, and has the camera fit what is selected, unless `reveal` is false: a click on the canvas leaves the camera where it is and drops a fit still owed, which would else jump to a selection no longer held. */
  select: (
    next: ComponentsSelection | undefined,
    options?: { reveal?: boolean },
  ) => void;
  /** Opens the Design system tab on the row of an atom's variant, selected and in focus, in the Overview: where Pages' "Tune" lands. */
  land: (atom: AtomName, variant: string) => void;
  /** The node Focus is on, none in the Overview. */
  focusNode: Ref<string | undefined>;
  /** The camera of the Focus view, which the toolbar drives while Focus is on. */
  focusCamera: FocusCamera;
}

const VARIANT_NAME = /^[\w?-]{1,80}$/;

/** A selection as the URL's `?component=` names it: its card, then the atom and the variant, `buttons/button:neutral-ghost`, the tab of a block, `block:HStack/center`, or the composition, `compositions/loyalty-banner`. */
export function componentKey(selection: ComponentsSelection): string {
  const { card, variant, sample, composition } = selection;
  if (composition) return `${card}/${composition}`;
  if (sample) return `${card}/${sample}`;
  return variant ? `${card}/${variant.atom}:${variant.variant}` : card;
}

/**
 * The selection a `?component=` names, on the rest cell of its variant; none
 * for a card the canvas has not, and no variant for an atom its card does not
 * draw. A tab of a block is known once the tabs are read, so none while
 * `tabs` is empty, and the card alone for a tab its card does not have.
 */
export function selectionOfKey(
  key: string,
  cards: CanvasCards,
  tabs?: ComponentTabs,
): ComponentsSelection | undefined {
  const [id = "", named] = key.split("/");
  const card = cards.byId(id);
  if (!card) return undefined;
  if (card.kind === "block" && named !== undefined) {
    if (tabs?.size === 0) return undefined;
    return tabIdsOf(card, tabs).includes(named)
      ? { card: card.id, sample: named }
      : { card: card.id };
  }
  if (card.id === COMPOSITIONS_CARD) {
    return named && COMPONENT_NAME_PATTERN.test(named)
      ? { card: card.id, composition: named }
      : { card: card.id };
  }
  const [atom, variant = ""] = (named ?? "").split(":");
  const sample = card.family?.variants.find((entry) => entry.atom === atom);
  return sample && VARIANT_NAME.test(variant)
    ? { card: card.id, variant: { atom: sample.atom, variant }, state: "rest" }
    : { card: card.id };
}

/** Whether a card draws its variants as cells the keyboard walks: an atom's card. */
export const hasCells = (card: ComponentCard | undefined): boolean =>
  card?.lane === "atom" && !!card.family;

function settled(
  next: ComponentsSelection,
  current: ComponentsSelection | undefined,
  context: {
    cards: CanvasCards;
    tabs: ComponentTabs | undefined;
    shown: ReadonlyMap<string, string>;
  },
): ComponentsSelection {
  const card = context.cards.byId(next.card);
  const kept = current?.card === next.card ? current.variant : undefined;
  const variant = hasCells(card)
    ? (next.variant ?? kept ?? card?.family?.variants[0])
    : undefined;
  const composition =
    next.card === COMPOSITIONS_CARD ? next.composition : undefined;
  const tabs = tabIdsOf(card, context.tabs);
  const wanted = next.sample ?? context.shown.get(next.card);
  const sample =
    tabs.length > 1 ? (tabs.find((id) => id === wanted) ?? tabs[0]) : undefined;
  return {
    card: next.card,
    ...(variant && { variant }),
    ...(variant && next.state && { state: next.state }),
    ...(sample && { sample }),
    ...(composition && { composition }),
  };
}

const BOARD_FRAME = "board";

function placeBoardFrame(
  board: Ref<OverviewFrame | undefined>,
  size: BoardSize | undefined,
): void {
  if (!size) {
    if (board.value) board.value = undefined;
    return;
  }
  const { width, height } = board.value?.rect ?? { width: 0, height: 0 };
  if (width === size.width && height === size.height) return;
  board.value = { id: BOARD_FRAME, rect: { x: 0, y: 0, ...size } };
}

/** The tab each block card shows, by card, and what keeps the one a selection picks. */
function tabMemory() {
  const shown = shallowRef<ReadonlyMap<string, string>>(new Map());
  return {
    shown,
    keep: (picked: ComponentsSelection | undefined): void => {
      if (picked?.sample && shown.value.get(picked.card) !== picked.sample) {
        shown.value = new Map(shown.value).set(picked.card, picked.sample);
      }
    },
  };
}

/**
 * The Design system tab's canvas, made with the editor so its camera and its
 * selection outlive a switch of tab, and so Pages can land on a card. The
 * camera is the Overview's, over the board and the cards: it shows every
 * frame the first time the tab opens, and again on a fit, and follows them
 * as their sizes come in until it is moved. Each selection owes the camera a
 * fit, which the canvas pays once it has measured what is selected: a landing
 * waits for the tab to open.
 */
export function useComponentsCanvas(options: {
  name: string;
  mode: Ref<MockupMode>;
  cards: Readonly<Ref<CanvasCards>>;
  /** The tabs of the block cards, once read: the tab of a card is kept in the selection only while its card has it. */
  tabs?: Readonly<Ref<ComponentTabs>>;
  /** The selection kept in the URL, as {@link componentKey} names it. */
  component?: Ref<string | undefined>;
  /** The node Focus is on, kept in the URL. */
  focus?: Ref<string | undefined>;
}): ComponentsCanvas {
  const focusNode = options.focus ?? ref<string>();
  const frames = shallowRef<readonly CardFrame[]>([]);
  const board = shallowRef<OverviewFrame>();
  const worldFrames = computed<readonly OverviewFrame[]>(() =>
    board.value ? [board.value, ...frames.value] : frames.value,
  );
  const isOpen = computed(() => options.mode.value === "design");
  const camera = useCanvasCamera({
    mockup: options.name,
    canvas: "design-system",
    isOpen,
    frames: worldFrames,
    fitPadding: computed(() => FIT_PADDING_PX),
    revealPadding: FOCUS_PADDING_PX,
  });
  const focusFrames = shallowRef<readonly OverviewFrame[]>([]);
  const isFocusOpen = computed(
    () => isOpen.value && focusNode.value !== undefined,
  );
  const focusCamera = useCanvasCamera({
    mockup: options.name,
    canvas: "components-focus",
    isOpen: isFocusOpen,
    frames: focusFrames,
    fitPadding: computed(() => FOCUS_PADDING_PX),
    revealPadding: FOCUS_PADDING_PX,
    fitView: (room) => focusFit(focusFrames.value, room, FOCUS_PADDING_PX),
  });
  const selected = ref<ComponentsSelection>();
  const owed = ref<ComponentsSelection>();
  const { shown, keep } = tabMemory();

  function select(
    next: ComponentsSelection | undefined,
    { reveal = true }: { reveal?: boolean } = {},
  ): void {
    selected.value =
      next &&
      settled(next, selected.value, {
        cards: options.cards.value,
        tabs: options.tabs?.value,
        shown: shown.value,
      });
    keep(selected.value);
    owed.value = reveal ? selected.value : undefined;
    const key = selected.value && componentKey(selected.value);
    if (options.component && options.component.value !== key)
      options.component.value = key;
  }

  const restore = () => {
    const kept = options.component?.value;
    const restored =
      kept === undefined || selected.value
        ? undefined
        : selectionOfKey(kept, options.cards.value, options.tabs?.value);
    if (restored) select(restored);
  };
  restore();
  watch([options.cards, () => options.tabs?.value], restore);

  return {
    ...camera,
    isOpen,
    frames,
    board,
    worldFrames,
    minimap: {
      frames: worldFrames,
      camera: camera.camera,
      viewport: camera.viewport.size,
      panBy: camera.panBy,
    },
    hasSize: camera.viewport.hasSize,
    room: camera.viewport.room,
    place: (next) => {
      if (JSON.stringify(next) !== JSON.stringify(frames.value)) {
        frames.value = next;
      }
    },
    placeBoard: (size) => placeBoardFrame(board, size),
    cards: options.cards,
    shown,
    selected,
    owed,
    select,
    focusNode,
    focusCamera: {
      ...focusCamera,
      isOpen: isFocusOpen,
      place: (next) => {
        if (JSON.stringify(next) !== JSON.stringify(focusFrames.value)) {
          focusFrames.value = next;
        }
      },
    },
    land: (atom, variant) => {
      const id = options.cards.value.cardOfAtom(atom);
      const card = id ? options.cards.value.byId(id) : undefined;
      if (!card) return;
      const sample = card.family?.variants.find(
        (entry) => entry.atom === atom && entry.variant === variant,
      );
      options.mode.value = "design";
      focusNode.value = undefined;
      select({
        card: card.id,
        variant: sample ?? { atom, variant },
        state: "rest",
      });
    },
  };
}
