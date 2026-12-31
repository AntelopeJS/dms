/** The factor the image is scaled by: a quarter of the frame's pixels, sharp enough for a zoomed-out canvas. */
const CAPTURE_SCALE = 0.5;

/** The longest side the image takes, which a canvas of every browser holds. */
const MAX_SIDE_PX = 16_384;

const IMAGE_TYPE = "image/webp";
const IMAGE_QUALITY = 0.8;

/** Resolves once a capture may take its next step. */
export type CapturePause = () => Promise<void>;

/** Lets the tasks waiting run first, so each step of a capture is a task of its own and the page around the frame draws between them. */
export function nextTask(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve));
}

/** Draws an SVG, `width` by `height` pixels, to an image, waiting on `pause` between its steps. */
export type Rasterizer = (
  svg: string,
  width: number,
  height: number,
  pause?: CapturePause,
) => Promise<Blob>;

/** A canvas `width` by `height` pixels, at least one each, and its context. */
function canvasOf(width: number, height: number) {
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(width));
  canvas.height = Math.max(1, Math.round(height));
  const context = canvas.getContext("2d");
  if (!context) throw new Error("A canvas cannot be drawn on");
  return { canvas, context };
}

/**
 * Has the browser draw `svg`, `width` by `height` pixels, and encodes it:
 * a Blob, WebP where the browser encodes it, else PNG, at half the size.
 * The SVG is drawn at its own size first, then that drawing shrunk: Firefox
 * lays a `<foreignObject>` out at the size it is drawn at, so an SVG drawn
 * straight at half its width would match the style rules of a narrow screen
 * and hide what they hide there, such as the sidebar. A side longer than
 * {@link MAX_SIDE_PX} is cut there. Each drawing waits on `pause` first.
 */
export async function rasterize(
  svg: string,
  width: number,
  height: number,
  pause: CapturePause = nextTask,
): Promise<Blob> {
  const image = new Image();
  image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  await image.decode();
  await pause();
  const full = canvasOf(
    Math.min(width, MAX_SIDE_PX),
    Math.min(height, MAX_SIDE_PX),
  );
  full.context.drawImage(image, 0, 0);
  await pause();
  const scale = Math.min(CAPTURE_SCALE, MAX_SIDE_PX / Math.max(width, height));
  const { canvas, context } = canvasOf(width * scale, height * scale);
  context.drawImage(
    full.canvas,
    0,
    0,
    full.canvas.width * scale,
    full.canvas.height * scale,
  );
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) =>
        blob ? resolve(blob) : reject(new Error("The image cannot be encoded")),
      IMAGE_TYPE,
      IMAGE_QUALITY,
    );
  });
}
