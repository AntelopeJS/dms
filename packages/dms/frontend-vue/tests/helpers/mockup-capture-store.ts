import type { PreviewTheme } from "../../layers/dms-ui/app/entries/utils/blockPreview";
import { storePageCapture } from "../../layers/dms-ui/app/entries/utils/mockupCaptures";

/** Stores a synthetic webp page capture for `mockup` / `page` / `key` / `scheme`. */
export function storeCapture(
  mockup: string,
  page: string,
  key: string,
  scheme: PreviewTheme = "light",
  imageName = key,
): void {
  storePageCapture(mockup, {
    page,
    scheme,
    key,
    image: new Blob([imageName], { type: "image/webp" }),
  });
}
