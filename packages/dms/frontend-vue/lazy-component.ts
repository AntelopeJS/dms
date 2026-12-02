import { defineAsyncComponent, type Component } from "vue";
import { isPreviewFrame } from "./layers/dms-core/app/entries/utils/previewFrame";

interface VueModule {
  default: Component;
}

/**
 * A component whose file loads on demand: the registry's blocks, pages, layouts
 * and error pages.
 *
 * It holds the mount of the page under the app's `<Suspense>` until its file
 * has arrived, except in a `/dms-preview` frame. The frame announces itself
 * to the page embedding it from its mount, and that page falls back to a
 * screenshot when it hears nothing soon: a block with a heavy file, such as
 * a rich text field, must not hold the announcement back. The frame draws
 * its blocks as their files arrive, as it does for every render it is sent.
 */
export function lazyComponent(loader: () => Promise<VueModule>): Component {
  return defineAsyncComponent({
    loader: async () => (await loader()).default,
    suspensible: !isPreviewFrame(),
  });
}
