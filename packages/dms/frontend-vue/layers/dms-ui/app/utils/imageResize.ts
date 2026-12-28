export interface ImageResizeBounds {
  maxWidth: number;
  maxHeight: number;
  fit?: "cover" | "contain";
}

interface ImageRegion {
  x: number;
  y: number;
  width: number;
  height: number;
}

function computeCropRegion(
  width: number,
  height: number,
  bounds: ImageResizeBounds,
): ImageRegion {
  if (bounds.fit !== "cover") {
    return { x: 0, y: 0, width, height };
  }

  const targetAspect = bounds.maxWidth / bounds.maxHeight;
  const cropWidth = Math.min(width, height * targetAspect);
  const cropHeight = Math.min(height, width / targetAspect);

  return {
    x: (width - cropWidth) / 2,
    y: (height - cropHeight) / 2,
    width: cropWidth,
    height: cropHeight,
  };
}

function canvasToBlob(
  canvas: HTMLCanvasElement,
  type: string,
): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, type));
}

/** The image types a canvas writes back. */
const RESIZABLE_TYPES: readonly string[] = [
  "image/png",
  "image/jpeg",
  "image/webp",
];

/** A canvas answers PNG where the browser has no encoder for the type, such as WebP in Safari. */
function encodedName(file: File, encodedType: string): string {
  if (encodedType === file.type) return file.name;
  return `${file.name.replace(/\.[^.]*$/, "")}.png`;
}

/**
 * Downscales an image file to fit within `bounds` before upload. With
 * `fit: "cover"` the image is first center-cropped to the target aspect
 * ratio (e.g. a square for avatar bounds), even within bounds. An image
 * within bounds that needs no crop is returned untouched; the source is never
 * upscaled. An image of another type than PNG, JPEG or WebP is returned
 * untouched too: a canvas would turn a GIF into a still PNG, and an SVG has no
 * pixels to take away.
 */
export async function resizeImageToBounds(
  file: File,
  bounds: ImageResizeBounds,
): Promise<File> {
  if (!RESIZABLE_TYPES.includes(file.type)) return file;

  const bitmap = await createImageBitmap(file, {
    imageOrientation: "from-image",
  });

  try {
    const crop = computeCropRegion(bitmap.width, bitmap.height, bounds);
    const scale = Math.min(
      1,
      bounds.maxWidth / crop.width,
      bounds.maxHeight / crop.height,
    );
    const targetWidth = Math.max(1, Math.round(crop.width * scale));
    const targetHeight = Math.max(1, Math.round(crop.height * scale));

    if (targetWidth === bitmap.width && targetHeight === bitmap.height) {
      return file;
    }

    const canvas = document.createElement("canvas");
    canvas.width = targetWidth;
    canvas.height = targetHeight;

    const context = canvas.getContext("2d");
    if (!context) {
      return file;
    }

    context.drawImage(
      bitmap,
      crop.x,
      crop.y,
      crop.width,
      crop.height,
      0,
      0,
      targetWidth,
      targetHeight,
    );

    const blob = await canvasToBlob(canvas, file.type);
    if (!blob) {
      return file;
    }

    return new File([blob], encodedName(file, blob.type), {
      type: blob.type,
    });
  } finally {
    bitmap.close();
  }
}
