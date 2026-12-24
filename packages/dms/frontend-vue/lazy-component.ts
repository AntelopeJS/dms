import { defineAsyncComponent, h, type Component } from "vue";
import { isPreviewFrame } from "./layers/dms-core/app/entries/utils/previewFrame";
import { holdPageHeaderActionsWhileLoading } from "./layers/dms-ui/app/composables/layout/pageHeaderLoads";

interface VueModule {
  default: Component;
}

/** What a preview frame draws in the place of a block whose file is still loading: nothing to see, and a busy mark for the capture to wait on. */
const PENDING_BLOCK: Component = () =>
  h("span", { hidden: true, "aria-busy": "true" });

/**
 * A component whose file loads on demand: the registry's blocks, pages, layouts
 * and error pages.
 *
 * It holds the mount of the page under the app's `<Suspense>` until its file
 * has arrived, except in a `/dms-preview` frame. The frame announces itself
 * to the page embedding it from its mount, and that page falls back to a
 * screenshot when it hears nothing soon: a block with a heavy file, such as
 * a rich text field, must not hold the announcement back. The frame draws
 * its blocks as their files arrive, as it does for every render it is sent,
 * and marks the place of each block still loading as busy, so the page that
 * captures the frame draws it once the file has arrived.
 */
export function lazyComponent(loader: () => Promise<VueModule>): Component {
  const isPreview = isPreviewFrame();
  return defineAsyncComponent({
    loader: async () => {
      const load = loader();
      if (import.meta.env.SSR) holdPageHeaderActionsWhileLoading(load);
      return (await load).default;
    },
    suspensible: !isPreview,
    ...(isPreview && { loadingComponent: PENDING_BLOCK, delay: 0 }),
  });
}
