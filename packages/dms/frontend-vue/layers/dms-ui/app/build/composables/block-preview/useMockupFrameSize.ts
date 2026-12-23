import {
  computed,
  readonly,
  ref,
  type Ref,
  type ShallowRef,
  watchEffect,
} from "vue";
import { useResizeObserver } from "@vueuse/core";
import { dotGridStyle } from "../../utils/dotGrid";
import { MOCKUP_WIDTHS, type MockupWidth } from "../../utils/mockup";
import { fillingHeight, wholePageZoom } from "../../utils/mockupFrame";
import { OVERVIEW_FRAME_WIDTH } from "../../utils/mockupOverview";

const FRAME_MIN_HEIGHT_PX = 240;

interface FrameSizeOptions {
  /** The canvas the frame is drawn in. */
  canvas: Readonly<ShallowRef<HTMLElement | null>>;
  width: Readonly<Ref<MockupWidth>>;
  /** The height the preview last reported for its page. */
  reportedHeight: Readonly<Ref<number | undefined>>;
  /** While it holds, the height that fills the canvas stays as it was, so the page is not laid out again on every step of a resize. */
  isHeld: Readonly<Ref<boolean>>;
}

/**
 * The size the page view draws the preview frame at: its true width, scaled
 * by the zoom, so the page lays out as on that screen, and at least as tall
 * as the canvas shows, so a short page fills the window and a long one
 * scrolls, the height that fills it held while `isHeld` does. Until a zoom
 * is chosen the frame is fitted: shrunk to the canvas's
 * width, never enlarged, and following the canvas as it resizes. The dots
 * behind it are the Overview's, scaled by the zoom from the canvas's content
 * origin: the canvas's `bg-local` scrolls them with the content.
 */
export function useMockupFrameSize(options: FrameSizeOptions) {
  const canvasWidth = ref(0);
  const canvasHeight = ref(0);
  useResizeObserver(options.canvas, ([entry]) => {
    canvasWidth.value = entry?.contentRect.width ?? 0;
    canvasHeight.value = entry?.contentRect.height ?? 0;
  });
  const frameWidth = computed(() => MOCKUP_WIDTHS[options.width.value]);
  const zoom = ref<number>();
  const fitScale = computed(() =>
    canvasWidth.value > 0
      ? Math.min(1, canvasWidth.value / frameWidth.value)
      : 1,
  );
  const wholePageScale = computed(() =>
    wholePageZoom(
      { width: canvasWidth.value, height: canvasHeight.value },
      {
        width: frameWidth.value,
        height: Math.max(
          options.reportedHeight.value ?? 0,
          FRAME_MIN_HEIGHT_PX,
        ),
      },
    ),
  );
  const scale = computed(() => zoom.value ?? fitScale.value);
  const fillHeight = ref(0);
  watchEffect(() => {
    const next = fillingHeight(canvasHeight.value, scale.value);
    if (!options.isHeld.value) fillHeight.value = next;
  });
  const frameHeight = computed(() =>
    Math.max(
      options.reportedHeight.value ?? 0,
      FRAME_MIN_HEIGHT_PX,
      fillHeight.value,
    ),
  );
  const previewStyle = computed(() => ({
    width: `${frameWidth.value}px`,
    height: `${frameHeight.value}px`,
  }));
  return {
    frameWidth,
    frameHeight,
    zoom,
    fitScale,
    wholePageScale,
    scale,
    fillHeight: readonly(fillHeight),
    /** How tall the page in view is on its own: `overviewHeight`, its height in the Overview, while the frame only is taller to fill the canvas, at the same width. */
    pageHeightOf: (overviewHeight = frameHeight.value) =>
      frameWidth.value === OVERVIEW_FRAME_WIDTH &&
      frameHeight.value <= fillHeight.value
        ? Math.min(overviewHeight, frameHeight.value)
        : frameHeight.value,
    previewStyle,
    dotStyle: computed(() => dotGridStyle({ x: 0, y: 0, zoom: scale.value })),
    boxStyle: computed(() => ({
      width: `${frameWidth.value * scale.value}px`,
      height: `${frameHeight.value * scale.value}px`,
    })),
    stageStyle: computed(() => ({
      ...previewStyle.value,
      transform: `scale(${scale.value})`,
      transformOrigin: "top left",
    })),
  };
}
