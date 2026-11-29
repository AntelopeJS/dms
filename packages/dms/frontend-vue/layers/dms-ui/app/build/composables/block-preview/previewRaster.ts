/** The factor the image is scaled by: a quarter of the frame's pixels, sharp enough for a zoomed-out canvas. */
const CAPTURE_SCALE = 0.5;

/** The longest side the image takes, which a canvas of every browser holds. */
const MAX_SIDE_PX = 16_384;

const IMAGE_TYPE = "image/webp";
const IMAGE_QUALITY = 0.8;

/** Draws an SVG, `width` by `height` pixels, to an image. */
export type Rasterizer = (
  svg: string,
  width: number,
  height: number,
) => Promise<Blob>;

/**
 * Has the browser draw `svg`, `width` by `height` pixels, and encodes it:
 * a Blob, WebP where the browser encodes it, else PNG, at half the size.
 */
export async function rasterize(
  svg: string,
  width: number,
  height: number,
): Promise<Blob> {
  const image = new Image();
  image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  await image.decode();
  const scale = Math.min(CAPTURE_SCALE, MAX_SIDE_PX / Math.max(width, height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  const context = canvas.getContext("2d");
  if (!context) throw new Error("A canvas cannot be drawn on");
  context.scale(scale, scale);
  context.drawImage(image, 0, 0);
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) =>
        blob ? resolve(blob) : reject(new Error("The image cannot be encoded")),
      IMAGE_TYPE,
      IMAGE_QUALITY,
    );
  });
}
