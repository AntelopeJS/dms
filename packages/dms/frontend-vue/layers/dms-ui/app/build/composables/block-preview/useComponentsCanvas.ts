import { computed, ref, shallowRef, watch, type Ref } from "vue";
import {
  compositionCardId,
  compositionOfCard,
  type CanvasCards,
  type CardFrame,
  type ComponentCard,
} from "../../utils/designComposition";
import type { PreviewRect } from "../../utils/blockPreviewMessages";
import { framesBounds, type OverviewFrame } from "../../utils/mockupOverview";
import { focusFit } from "../../utils/componentsFocus";
import type { RegistryVariant, SampleState } from "../../utils/designRegistry";
import type { AtomName } from "../../utils/designComponents";
import { COMPONENT_NAME_PATTERN } from "../../utils/mockupComponents";
import type { MockupMode } from "../../utils/mockupModes";
import type { ViewportRoom } from "../../utils/canvasRoom";
import { useCanvasCamera, type CanvasCamera } from "./useCanvasCamera";

const FIT_PADDING_PX = 72;

const FOCUS_PADDING_PX = 48;

/**
 * What is selected on the Components canvas: a card, for an atom the variant
 * the inspector tunes, and the state of that variant the focus is on, one
 * cell of the card; no state while the focus is on the card itself. In the
 * project's compositions card, the named composition selected, by name.
 */
export interface ComponentsSelection {
  card: string;
  variant?: RegistryVariant;
  state?: SampleState;
  composition?: string;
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

/** The camera of Focus, the Components mode's second view: a canvas of its own, fitted to the node in focus and its links. */
export interface FocusCamera extends CanvasCamera {
  /** Whether Focus shows: the Components mode is on screen and a node is in focus. */
  isOpen: Readonly<Ref<boolean>>;
  /** Records where Focus measured the node in focus and each column, as {@link focusFit} reads them. */
  place: (frames: readonly OverviewFrame[]) => void;
}

/** The Components mode's canvas: where its cards sit, its camera, and what is selected. */
export interface ComponentsCanvas extends CanvasCamera {
  /** The cards the canvas draws, read from the block registry and the installed modules. */
  cards: Readonly<Ref<CanvasCards>>;
  /** The module whose components alone the canvas and the outline show, none for every card. */
  module: Ref<string | undefined>;
  /** Whether the Components mode shows: the canvas stays mounted while another mode does. */
  isOpen: Readonly<Ref<boolean>>;
  /** Each card's frame, as the canvas measured it. */
  frames: Readonly<Ref<readonly CardFrame[]>>;
  /** Records where the canvas measured each card. */
  place: (frames: readonly CardFrame[]) => void;
  /** Whether the canvas has a size yet: a fit waits for it. */
  hasSize: Readonly<Ref<boolean>>;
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
  /** Opens the Components mode on the row of an atom's variant, selected and in focus, in the Overview: where Pages' "Tune" lands. */
  land: (atom: AtomName, variant: string) => void;
  /** The node Focus is on, none in the Overview. */
  focusNode: Ref<string | undefined>;
  /** The camera of the Focus view, which the toolbar drives while Focus is on. */
  focusCamera: FocusCamera;
}

const VARIANT_NAME = /^[\w?-]{1,80}$/;

/** A selection as the URL's `?component=` names it: its card, then the atom and the variant, `buttons/button:neutral-ghost`, or the composition, `compositions/loyalty-banner`. */
export function componentKey(selection: ComponentsSelection): string {
  const { card, variant, composition } = selection;
  if (composition) return `${card}/${composition}`;
  return variant ? `${card}/${variant.atom}:${variant.variant}` : card;
}

/** The selection a `?component=` names, on the rest cell of its variant; none for a card the canvas has not, and no variant for an atom its card does not draw. */
export function selectionOfKey(
  key: string,
  cards: CanvasCards,
): ComponentsSelection | undefined {
  const [id = "", named] = key.split("/");
  const card = cards.byId(id);
  if (!card) return undefined;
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

/** The least zoom the canvas opens at: compositions drawn, not name tiles. */
export const OPENING_ZOOM = 0.5;

const isProjectCard = (frame: CardFrame, cards: CanvasCards): boolean =>
  compositionOfCard(frame.id) !== undefined ||
  cards.byId(frame.id)?.lane === "project";

/**
 * Where the canvas opens in `room`: the first rows of the project's lane at
 * {@link OPENING_ZOOM} or closer, with the organisms at its left edge when
 * they fit beside the first column of compositions; none before the
 * project's cards are measured.
 */
export function projectOpening(
  frames: readonly CardFrame[],
  room: ViewportRoom,
  padding: number,
  cards: CanvasCards,
): PreviewRect | undefined {
  const projectFrames = frames.filter((frame) => isProjectCard(frame, cards));
  const project = framesBounds(projectFrames);
  if (!project) return undefined;
  const organisms = framesBounds(
    frames.filter((frame) => cards.byId(frame.id)?.lane === "organism"),
  );
  const shown = {
    width: Math.max(1, room.width - padding * 2),
    height: Math.max(1, room.height - padding * 2),
  };
  const widest = shown.width / OPENING_ZOOM;
  const firstColumn = Math.min(
    ...projectFrames.map((frame) => frame.rect.width),
  );
  const x =
    organisms && project.x + firstColumn - organisms.x <= widest
      ? organisms.x
      : project.x;
  const width = Math.min(project.x + project.width - x, widest);
  return {
    x,
    y: Math.min(project.y, organisms?.y ?? project.y),
    width,
    height: (width * shown.height) / shown.width,
  };
}

/** Whether a card draws its variants as cells the keyboard walks: an atom's card. */
export const hasCells = (card: ComponentCard | undefined): boolean =>
  card?.lane === "atom" && !!card.family;

function settled(
  next: ComponentsSelection,
  current: ComponentsSelection | undefined,
  cards: CanvasCards,
): ComponentsSelection {
  const card = cards.byId(next.card);
  const kept = current?.card === next.card ? current.variant : undefined;
  const variant = hasCells(card)
    ? (next.variant ?? kept ?? card?.family?.variants[0])
    : undefined;
  const composition =
    next.card === COMPOSITIONS_CARD ? next.composition : undefined;
  return {
    card: next.card,
    ...(variant && { variant }),
    ...(variant && next.state && { state: next.state }),
    ...(composition && { composition }),
  };
}

/**
 * The Components mode's canvas, made with the editor so its camera and its
 * selection outlive a switch of mode, and so Pages can land on a card. The
 * camera is the Overview's, fitted to the cards until it is moved. Each
 * selection owes the camera a fit, which the canvas pays once it has measured
 * what is selected: a landing waits for the mode to open.
 */
export function useComponentsCanvas(options: {
  name: string;
  mode: Ref<MockupMode>;
  cards: Readonly<Ref<CanvasCards>>;
  /** The selection kept in the URL, as {@link componentKey} names it. */
  component?: Ref<string | undefined>;
  /** The node Focus is on, kept in the URL. */
  focus?: Ref<string | undefined>;
}): ComponentsCanvas {
  const focusNode = options.focus ?? ref<string>();
  const frames = shallowRef<readonly CardFrame[]>([]);
  const isOpen = computed(() => options.mode.value === "components");
  const camera = useCanvasCamera({
    mockup: options.name,
    canvas: "components",
    isOpen,
    frames,
    fitPadding: computed(() => FIT_PADDING_PX),
    revealPadding: FOCUS_PADDING_PX,
    opening: (room) =>
      projectOpening(frames.value, room, FIT_PADDING_PX, options.cards.value),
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

  function select(
    next: ComponentsSelection | undefined,
    { reveal = true }: { reveal?: boolean } = {},
  ): void {
    selected.value = next && settled(next, selected.value, options.cards.value);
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
        : selectionOfKey(kept, options.cards.value);
    if (restored) select(restored);
  };
  restore();
  watch(options.cards, restore);

  return {
    ...camera,
    isOpen,
    frames,
    hasSize: camera.viewport.hasSize,
    room: camera.viewport.room,
    place: (next) => {
      if (JSON.stringify(next) !== JSON.stringify(frames.value)) {
        frames.value = next;
      }
    },
    cards: options.cards,
    module: ref<string>(),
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
      options.mode.value = "components";
      focusNode.value = undefined;
      select({
        card: card.id,
        variant: sample ?? { atom, variant },
        state: "rest",
      });
    },
  };
}
