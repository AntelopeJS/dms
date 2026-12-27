import type { AsyncComponentLoader, Component } from "vue";
import { isFunction } from "#dms-core/app/utils/type-check";
import {
  blocksDrawIdentities,
  IdentityCell,
} from "#dms-ui/app/entries/composables/data-types/identityCell";
import { preloadPhoneFormat } from "#dms-ui/app/entries/composables/data-types/phoneFormat";

function withChildren(info: ComponentInfo | undefined): ComponentInfo[] {
  if (!info) return [];
  const children = info.children ?? [];
  return [info, ...children.flatMap((child) => withChildren(child.component))];
}

function pageLayoutComponents(
  layout: PageLayout | null | undefined,
): ComponentInfo[] {
  return [
    ...(layout?.layout?.children ?? []).map((child) => child.component),
    ...Object.values(layout?.components ?? {}),
  ].flatMap(withChildren);
}

/**
 * Collect every componentName referenced by a page layout: the top-level
 * components and all their nested children, and the children of the layout
 * component. The layout component itself is a layout the frontend modules
 * register apart from components (`registerLayout`), which the renderer
 * loads with the page: looked up among the components, it is not found.
 */
export function collectPageLayoutComponentNames(
  layout: PageLayout | null | undefined,
): string[] {
  const names = pageLayoutComponents(layout).flatMap(
    ({ componentName }) => componentName || [],
  );
  return [...new Set(names)];
}

/** A component `defineAsyncComponent` made, which keeps its chunk loader. */
interface AsyncComponentWithLoader {
  __asyncLoader: AsyncComponentLoader;
}

function hasAsyncLoader(
  component: Component,
): component is Component & AsyncComponentWithLoader {
  return "__asyncLoader" in component && isFunction(component.__asyncLoader);
}

function loadPageLayoutComponents(layout: PageLayout | null | undefined) {
  const blocks = pageLayoutComponents(layout);
  const components = collectPageLayoutComponentNames(layout).map((name) =>
    resolveDmsComponent(name),
  );
  if (blocksDrawIdentities(blocks)) components.push(IdentityCell);
  return Promise.all([
    ...components.flatMap((component) =>
      component && hasAsyncLoader(component) ? [component.__asyncLoader()] : [],
    ),
    preloadPhoneFormat(blocks),
  ]);
}

export const PAGE_COMPONENTS_WAIT_MS = 3_000;

/**
 * Start fetching the chunks of every component a page layout references, and
 * of the phone formatter and the identity cell its blocks use, in parallel, instead of letting each
 * <Component :is> trigger its own fetch when it mounts (which waterfalls for
 * nested children).
 * No-op on the server: SSR resolves async components during render.
 *
 * Settles once they are all in, or failed, or after
 * `PAGE_COMPONENTS_WAIT_MS`: the page's setup awaits it, so a client
 * navigation shows the page with its blocks' code there. A lazy block
 * renders nothing until its chunk lands, then pushes the page down and
 * draws its skeleton again.
 */
export function preloadPageLayoutComponents(
  layout: PageLayout | null | undefined,
): Promise<void> {
  if (import.meta.env.SSR) return Promise.resolve();

  const loaded = loadPageLayoutComponents(layout).then(
    () => {},
    () => {},
  );
  return Promise.race([
    loaded,
    new Promise<void>((resolve) =>
      setTimeout(resolve, PAGE_COMPONENTS_WAIT_MS),
    ),
  ]);
}
