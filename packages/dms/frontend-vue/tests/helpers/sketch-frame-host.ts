// @vitest-environment jsdom
import { afterEach, beforeEach, vi } from "vitest";
import {
  createApp,
  h,
  nextTick,
  type App,
  type Ref,
  type FunctionalComponent,
} from "vue";
import type { PreviewSketch } from "../../layers/dms-ui/app/entries/utils/blockPreview";
import BlockPreviewSketch from "../../layers/dms-ui/app/entries/components/block-preview/BlockPreviewSketch";

let app: App | undefined;
let element: HTMLElement;

/** The element the sketch under test is mounted in, made fresh before each test. */
export const host = (): HTMLElement => element;

/** Stands in for Nuxt UI's tooltip: it draws its trigger and records the text it would show and the side it opens on. */
const UTooltip: FunctionalComponent<{
  text?: string;
  content?: { side?: string };
}> = (props, { slots }) =>
  h(
    "span",
    {
      "data-tooltip": props.text ?? "",
      "data-tooltip-side": props.content?.side ?? "",
    },
    slots.default?.(),
  );
UTooltip.props = ["text", "content"];

const UIcon: FunctionalComponent<{ name?: string }> = (props) =>
  h("i", { "data-icon": props.name });
UIcon.props = ["name"];

/** Stands in for Nuxt UI's button: a native button carrying the attributes it is given. */
const UButton: FunctionalComponent = (_props, { attrs }) =>
  h("button", { type: "button", ...attrs });
UButton.inheritAttrs = false;

export function mountSketch(
  sketch: PreviewSketch,
  routeParams?: Record<string, string>,
): void {
  app = createApp({
    render: () => h(BlockPreviewSketch, { sketch, routeParams }),
  });
  app.component("UTooltip", UTooltip);
  app.component("UIcon", UIcon);
  app.component("UButton", UButton);
  app.mount(element);
}

/** Mounts the sketch the ref holds, drawn again when the ref changes. */
export function mountSketchRef(sketch: Readonly<Ref<PreviewSketch>>): void {
  app = createApp({
    render: () => h(BlockPreviewSketch, { sketch: sketch.value }),
  });
  app.mount(element);
}

export const PAGE_LINK_SKETCH: PreviewSketch = {
  html: '<a href="/mockup?name=demo&amp;page=order-edit&amp;record={{params.id}}" target="_top">Edit</a>',
  height: 120,
};

export async function settle(): Promise<void> {
  await nextTick();
  await new Promise((resolve) => setTimeout(resolve));
  await nextTick();
}

export const frame = () =>
  host().querySelector<HTMLIFrameElement>(
    "iframe[data-dms-preview-sketch-frame]",
  );

export const PAGE_LINK =
  '<a href="/mockup?name=demo&amp;page=order" target="_top">Order</a>';

/** Mounts each test's sketch in a fresh host, with the translations and theme it needs, and unmounts it after. */
export function useSketchHost(): void {
  beforeEach(() => {
    vi.stubGlobal("useI18n", () => ({ t: (key: string) => key }));
    element = document.createElement("div");
    document.body.append(element);
    document.documentElement.className = "light";
  });

  afterEach(() => {
    app?.unmount();
    element.remove();
    vi.unstubAllGlobals();
  });
}
