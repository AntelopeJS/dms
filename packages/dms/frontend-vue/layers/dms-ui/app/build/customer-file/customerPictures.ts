import { isString } from "../../../../dms-core/app/utils/type-check";
import { OVERVIEW_FRAME_WIDTH } from "../utils/mockupOverview";
import type { CustomerPicture } from "./customerFile";

const THUMBNAIL_WIDTH = 640;

/** The longest side a WebP picture holds. */
const MAX_SIDE = 16_383;

const QUALITY = { thumbnail: 0.8, full: 0.9 } as const;

function dataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    const unread = () => reject(new Error("a picture could not be read"));
    reader.onload = () => {
      if (isString(reader.result)) resolve(reader.result);
      else unread();
    };
    reader.onerror = unread;
    reader.readAsDataURL(blob);
  });
}

/** `bitmap` drawn `width` wide, as WebP, or as JPEG in a browser that writes no WebP and would answer a PNG many times the size. */
async function encoded(
  bitmap: ImageBitmap,
  width: number,
  quality: number,
): Promise<string> {
  const scale = Math.min(width / bitmap.width, MAX_SIDE / bitmap.height);
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const context = canvas.getContext("2d");
  if (!context) throw new Error("the browser draws no picture");
  context.imageSmoothingQuality = "high";
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  const blobOf = (type: string) =>
    new Promise<Blob | null>((resolve) => {
      canvas.toBlob(resolve, type, quality);
    });
  const webp = await blobOf("image/webp");
  const blob = webp?.type === "image/webp" ? webp : await blobOf("image/jpeg");
  if (!blob) throw new Error("the browser could not write a picture");
  return dataUrl(blob);
}

/** The two pictures the file holds of a page, from the PNG the export drew of it. */
export async function customerPicture(png: Blob): Promise<CustomerPicture> {
  const bitmap = await createImageBitmap(png);
  try {
    return {
      thumbnail: await encoded(bitmap, THUMBNAIL_WIDTH, QUALITY.thumbnail),
      full: await encoded(bitmap, bitmap.width, QUALITY.full),
      height: Math.round((bitmap.height * OVERVIEW_FRAME_WIDTH) / bitmap.width),
    };
  } finally {
    bitmap.close();
  }
}
