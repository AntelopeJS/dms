import {
  createSSRApp,
  h,
  type App,
  type Component,
  type FunctionalComponent,
} from "vue";
import { renderToString } from "vue/server-renderer";
import type { ComponentInfo } from "../../layers/dms-core/app/types/page";
import { COMPONENT_PREFIX, registerComponents } from "../../layer-components";
import RecursiveComponent from "../../layers/dms-ui/app/components/RecursiveComponent.vue";
import { resolveComponentChildren } from "../../layers/dms-ui/app/utils/componentTree";

/** Minimal `UAlert` stub for SSR page tests. */
export const PageAlertStub: FunctionalComponent<{ title?: string }> = (
  props,
  { attrs },
) => h("div", { ...attrs, role: "alert" }, props.title);
PageAlertStub.props = ["title"];

/** Returns all layer components keyed by their prefixed registration name. */
export function registeredLayerComponents(): Map<string, Component> {
  const registered = new Map<string, Component>();
  registerComponents({
    registerComponent: (name, component) =>
      registered.set(`${COMPONENT_PREFIX}${name}`, component),
  });
  return registered;
}

/** Builds a root render function wrapping `node` inside `RecursiveComponent`. */
export function pageRoot(
  id: string,
  node: ComponentInfo,
): () => ReturnType<typeof h> {
  const [component] = resolveComponentChildren([{ id, component: node }]);
  return () =>
    h(RecursiveComponent, { component, pageId: "page", componentId: id });
}

/** Creates an SSR app with `UAlert` and `DmsRecursiveComponent` installed. */
export function pageSsrApp(
  root: () => ReturnType<typeof h>,
  setup?: (app: App) => void,
): App {
  const app = createSSRApp(root);
  app.component("UAlert", PageAlertStub);
  app.component("DmsRecursiveComponent", RecursiveComponent);
  setup?.(app);
  return app;
}

/** Renders `root` to an off-document `div`. */
export async function renderPageHtml(app: App): Promise<HTMLElement> {
  const host = document.createElement("div");
  host.innerHTML = await renderToString(app);
  return host;
}

/** Returns the text of every preview issue notice rendered inside `host`. */
export const previewIssues = (host: HTMLElement): Array<string | null> =>
  [...host.querySelectorAll("[data-dms-preview-issue]")].map(
    (issue) => issue.textContent,
  );
