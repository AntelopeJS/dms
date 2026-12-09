import { computed, shallowRef, type Ref } from "vue";
import type { MockupMode } from "../../utils/mockupModes";
import type { OverviewFrame } from "../../utils/mockupOverview";
import { useCanvasCamera, type CanvasCamera } from "./useCanvasCamera";

/** The room kept between the viewport's edges and the board a fit shows. */
const FIT_PADDING_PX = 40;

/** The least zoom of the Design system canvas, which no wheel, pinch, button or fit goes under. */
export const DESIGN_MIN_ZOOM = 0.25;

const BOARD_FRAME = "board";

/** The size the board is drawn at, in the world's own pixels. */
export interface BoardSize {
  width: number;
  height: number;
}

/** The Design system mode's canvas: the specimen board as one frame of the world, and the camera over it. */
export interface DesignCanvas extends CanvasCamera {
  /** Whether the Design system mode shows: the canvas stays mounted while another mode does. */
  isOpen: Readonly<Ref<boolean>>;
  /** The board's frame, none while it is not drawn. */
  frames: Readonly<Ref<readonly OverviewFrame[]>>;
  /** Whether the canvas has a size yet: a fit waits for it. */
  hasSize: Readonly<Ref<boolean>>;
  /** Records the size the board is drawn at, or that it is not drawn. */
  place: (size: BoardSize | undefined) => void;
}

/**
 * The Design system mode's canvas, made with the editor so its camera
 * outlives a switch of mode. The board is its one frame, at its natural size
 * and at the world's origin. The camera opens fitted to the board's width,
 * from its top and never past 100%, and a fit returns to that view; no zoom
 * goes under {@link DESIGN_MIN_ZOOM}.
 */
export function useDesignCanvas(options: {
  name: string;
  mode: Ref<MockupMode>;
}): DesignCanvas {
  const frames = shallowRef<readonly OverviewFrame[]>([]);
  const isOpen = computed(() => options.mode.value === "design");
  const camera = useCanvasCamera({
    mockup: options.name,
    canvas: "design",
    isOpen,
    frames,
    fitPadding: computed(() => FIT_PADDING_PX),
    revealPadding: FIT_PADDING_PX,
    minZoom: DESIGN_MIN_ZOOM,
    fitBy: "width",
  });
  return {
    ...camera,
    isOpen,
    frames,
    hasSize: camera.viewport.hasSize,
    place: (size) => {
      const [board] = frames.value;
      if (!size) {
        if (board) frames.value = [];
        return;
      }
      const { width, height } = board?.rect ?? { width: 0, height: 0 };
      if (width === size.width && height === size.height) return;
      frames.value = [{ id: BOARD_FRAME, rect: { x: 0, y: 0, ...size } }];
    },
  };
}
