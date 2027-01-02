import { readAsDataUrl } from "../composables/block-preview/previewCaptureAssets";
import { OVERVIEW_FRAME_WIDTH } from "../utils/mockupOverview";
import type { CustomerImage, CustomerPicture } from "./customerFile";

const THUMBNAIL_WIDTH = 640;

/** The longest side a WebP picture holds. */
const MAX_SIDE = 16_383;

const QUALITY = { thumbnail: 0.8, full: 0.9 } as const;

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
  return readAsDataUrl(blob);
}

/** The two images of the picture of a page from the PNG drawn of it, each a data URL, small for the diagram and the flows, and at the page's own size, with the height the diagram draws it at. */
export async function pictureImages(
  png: Blob,
): Promise<{ thumbnail: string; full: string; height: number }> {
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

/** The hex SHA-1 digest of `png`, as the history names the image of a page sent. */
async function digestOf(png: Blob): Promise<string> {
  const hash = await crypto.subtle.digest("SHA-1", await png.arrayBuffer());
  return Array.from(new Uint8Array(hash), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
}

/** A picture drawn ahead: its two images, by the digest of their bytes, and the height the diagram draws it at. */
export interface KeptPicture {
  thumbnail: string;
  full: string;
  height: number;
}

/** The images of a file, as {@link customerPictures} gathers them. */
export interface CustomerPictures {
  /** The data URL of each image, by its key. */
  urls: ReadonlyMap<CustomerImage, string>;
  /** The picture of a page from the PNG drawn of it, encoded once however many versions and pages show it; `digest` names the PNG when its digest is known. */
  of: (png: Blob, digest?: string) => Promise<CustomerPicture>;
  /** The picture of the PNG of `digest` when the file holds it already, so its PNG need not be read again. */
  known: (digest: string) => Promise<CustomerPicture> | undefined;
  /** The picture `kept`, each of its images read with `url`, by its digest, once however many versions and pages show it; undefined when one of them cannot be read. */
  adopt: (
    kept: KeptPicture,
    url: (digest: string) => Promise<string | undefined>,
  ) => Promise<CustomerPicture | undefined>;
}

/**
 * The pictures a file holds of its pages, each image once: a page sent
 * unchanged in several versions has one picture, under the digest of its
 * bytes. Each picture is two images, small for the diagram and the flows, and
 * at the page's own size: those of a picture drawn ahead, or encoded here of
 * the PNG a version was sent with before the pages were drawn ahead.
 */
export function customerPictures(): CustomerPictures {
  const urls = new Map<CustomerImage, string>();
  const byDigest = new Map<string, Promise<CustomerPicture>>();
  const images = new Map<string, Promise<CustomerImage | undefined>>();
  const keep = (url: string): CustomerImage => {
    const key = urls.size.toString(36);
    urls.set(key, url);
    return key;
  };
  const imageOf = (
    digest: string,
    url: (digest: string) => Promise<string | undefined>,
  ) => {
    const known = images.get(digest);
    if (known) return known;
    const image = url(digest).then((read) =>
      read === undefined ? undefined : keep(read),
    );
    images.set(digest, image);
    return image;
  };
  async function encode(png: Blob): Promise<CustomerPicture> {
    const { thumbnail, full, height } = await pictureImages(png);
    return { thumbnail: keep(thumbnail), full: keep(full), height };
  }
  return {
    urls,
    async of(png, digest) {
      const key = digest ?? (await digestOf(png));
      const known = byDigest.get(key);
      if (known) return known;
      const picture = encode(png);
      byDigest.set(key, picture);
      return picture;
    },
    known: (digest) => byDigest.get(digest),
    async adopt({ thumbnail, full, height }, url) {
      const small = await imageOf(thumbnail, url);
      const large = await imageOf(full, url);
      return small === undefined || large === undefined
        ? undefined
        : { thumbnail: small, full: large, height };
    },
  };
}
