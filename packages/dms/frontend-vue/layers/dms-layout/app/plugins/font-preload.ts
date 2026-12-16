import { isPreviewPath } from "#dms-core/app/entries/utils/previewFrame";
import geistVariable from "../assets/fonts/Geist-Variable.woff2";

const FONT_TYPE = "font/woff2";

/**
 * Server only: the link only matters in the server-rendered head. A
 * `/dms-preview` frame sets its text in its design system's own font, so
 * Geist would go unused there.
 */
export default defineDmsPlugin(() => {
  if (!import.meta.env.SSR || isPreviewPath(useDmsRoute().path)) return;
  useHead({
    link: [
      {
        rel: "preload",
        as: "font",
        type: FONT_TYPE,
        href: geistVariable,
        crossorigin: "anonymous",
      },
    ],
  });
});
