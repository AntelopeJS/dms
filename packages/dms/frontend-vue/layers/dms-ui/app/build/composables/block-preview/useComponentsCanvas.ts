import { computed, ref, shallowRef, type Ref } from "vue";
import {
  cardById,
  cardOfAtom,
  type CardFrame,
  type ComponentCard,
} from "../../utils/designComposition";
import type { RegistryVariant, SampleState } from "../../utils/designRegistry";
import type { AtomName } from "../../utils/designComponents";
import type { MockupMode } from "../../utils/mockupModes";
import type { ViewportRoom } from "../../utils/canvasRoom";
import { useCanvasCamera, type CanvasCamera } from "./useCanvasCamera";

/** The room kept around the cards a fit shows, lane titles included. */
const FIT_PADDING_PX = 72;

/** The room kept around a card or a row the camera reveals or focuses. */
const FOCUS_PADDING_PX = 48;

/**
 * What is selected on the Components canvas: a card, for an atom the variant
 * the inspector tunes, and the state of that variant the focus is on, one
 * cell of the card; no state while the focus is on the card itself.
 */
export interface ComponentsSelection {
  card: string;
  variant?: RegistryVariant;
  state?: SampleState;
}

/** The Components mode's canvas: where its cards sit, its camera, and what is selected. */
export interface ComponentsCanvas extends CanvasCamera {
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
  /** Selects a card, a variant of an atom and a cell of it, and has the camera fit what is selected. */
  select: (next: ComponentsSelection | undefined) => void;
  /** Opens the Components mode on the row of an atom's variant, selected and in focus: where Pages' "Tune" lands. */
  land: (atom: AtomName, variant: string) => void;
}

/** Whether a card draws its variants as cells the keyboard walks: an atom's card. */
export const hasCells = (card: ComponentCard | undefined): boolean =>
  card?.lane === "atom" && !!card.family;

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
}): ComponentsCanvas {
  const frames = shallowRef<readonly CardFrame[]>([]);
  const isOpen = computed(() => options.mode.value === "components");
  const camera = useCanvasCamera({
    mockup: options.name,
    canvas: "components",
    isOpen,
    frames,
    fitPadding: computed(() => FIT_PADDING_PX),
    revealPadding: FOCUS_PADDING_PX,
  });
  const selected = ref<ComponentsSelection>();
  const owed = ref<ComponentsSelection>();

  function select(next: ComponentsSelection | undefined): void {
    const card = next && cardById(next.card);
    const kept =
      selected.value?.card === next?.card ? selected.value?.variant : undefined;
    const variant = hasCells(card)
      ? (next?.variant ?? kept ?? card?.family?.variants[0])
      : undefined;
    selected.value = next && {
      card: next.card,
      ...(variant && { variant }),
      ...(variant && next.state && { state: next.state }),
    };
    owed.value = selected.value;
  }

  return {
    ...camera,
    frames,
    hasSize: camera.viewport.hasSize,
    room: camera.viewport.room,
    place: (next) => {
      if (JSON.stringify(next) !== JSON.stringify(frames.value)) {
        frames.value = next;
      }
    },
    selected,
    owed,
    select,
    land: (atom, variant) => {
      const id = cardOfAtom(atom);
      const card = id ? cardById(id) : undefined;
      if (!card) return;
      const sample = card.family?.variants.find(
        (entry) => entry.atom === atom && entry.variant === variant,
      );
      options.mode.value = "components";
      select({
        card: card.id,
        variant: sample ?? { atom, variant },
        state: "rest",
      });
    },
  };
}
