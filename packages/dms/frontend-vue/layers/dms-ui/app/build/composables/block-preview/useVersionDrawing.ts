import { computed, onMounted, onScopeDispose, ref, watch } from "vue";
import type {
  CustomerFileData,
  CustomerPicture,
} from "../../customer-file/customerFile";
import { pictureImages } from "../../customer-file/customerPictures";
import { readQueryValue } from "../../utils/mockup";
import type { MockupVersions } from "./useMockupVersions";

/** What the viewer offers the Studio's drawing of a version in the background, once the viewer shows that version with its design. */
interface VersionDrawing {
  version: number;
  /** What the view of the version holds, of the pages and states `drawn` and their pictures. */
  view: (input: {
    drawn: string[];
    pictures: Record<string, CustomerPicture>;
  }) => Promise<CustomerFileData>;
}

declare global {
  interface Window {
    dmsVersionDrawing?: VersionDrawing;
    /** The two images of a page's picture from the PNG drawn of it, in base64, as the customer file holds them: what the Studio's drawing of pages keeps of each. */
    dmsPictureImages?: (
      png: string,
    ) => Promise<{ thumbnail: string; full: string; height: number }>;
  }
}

/** A version number as `?version=` names it. */
const VERSION = /^[1-9]\d{0,8}$/;

/**
 * The version `?version=` asks the viewer to draw, which the Studio's
 * drawing of each version for the staging opens: the viewer previews it,
 * and `held` stays true, so the canvas draws nothing, until that version
 * and the design it was made with, which `designShown` names once it is in
 * place, are both shown. Without `?version=`, nothing is held.
 */
export function useAskedVersion(
  history: Pick<MockupVersions, "preview" | "previewing">,
) {
  const raw = readQueryValue(useDmsRoute().query.version);
  const asked =
    raw !== undefined && VERSION.test(raw) ? Number(raw) : undefined;
  const designShown = ref<number>();
  onMounted(() => {
    if (asked !== undefined) history.preview(asked).catch(() => undefined);
  });
  return {
    asked,
    designShown,
    held: computed(
      () =>
        asked !== undefined &&
        (history.previewing.value?.seq !== asked ||
          designShown.value !== asked),
    ),
  };
}

function pngOf(base64: string): Blob {
  const bytes = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
  return new Blob([bytes], { type: "image/png" });
}

/**
 * Offers the Studio's drawing of pages `window.dmsPictureImages`, the
 * pictures the customer file encodes of each PNG drawn, and
 * `window.dmsVersionDrawing` while the viewer shows the version `asked`
 * names with its design: the view `viewOf` makes of the pictures of that
 * version.
 */
export function offerVersionDrawing(
  asked: ReturnType<typeof useAskedVersion>,
  viewOf: (
    drawn: ReadonlySet<string>,
    pictures: ReadonlyMap<string, CustomerPicture>,
  ) => CustomerFileData,
): void {
  if (typeof window === "undefined") return;
  window.dmsPictureImages = (png) => pictureImages(pngOf(png));
  onScopeDispose(() => {
    window.dmsPictureImages = undefined;
  });
  const version = asked.asked;
  if (version === undefined) return;
  watch(
    asked.held,
    (held) => {
      window.dmsVersionDrawing = held
        ? undefined
        : {
            version,
            view: ({ drawn, pictures }) =>
              Promise.resolve(
                viewOf(new Set(drawn), new Map(Object.entries(pictures))),
              ),
          };
    },
    { immediate: true },
  );
  onScopeDispose(() => {
    window.dmsVersionDrawing = undefined;
  });
}
