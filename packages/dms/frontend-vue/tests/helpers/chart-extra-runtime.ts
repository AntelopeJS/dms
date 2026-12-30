import { createApp, defineComponent, h, type App, type Component } from "vue";
import { vi } from "vitest";
import { useToast } from "@nuxt/ui/runtime/composables/useToast.js";
import { useOverlay } from "@nuxt/ui/runtime/composables/useOverlay.js";
import { engine } from "./api-data-runtime";
import { BLOCK_CONTAINER_GLOBALS } from "./block-network-runtime";
import { stubBlockRuntime } from "./block-runtime";
import { stubObservers } from "./fake-observers";
import Card from "../../layers/dms-ui/app/components/card/CardPanel.vue";

export async function extraRuntime(
  fetch: Parameters<typeof stubBlockRuntime>[0],
) {
  await stubBlockRuntime(fetch);
  for (const [name, value] of Object.entries({
    useToast,
    useOverlay,
    ...BLOCK_CONTAINER_GLOBALS,
  }))
    vi.stubGlobal(name, value);
}

export function provideExtraRuntime(app: App, server = false) {
  const runtime = engine.createDmsFrontendRuntime(undefined, undefined, server);
  engine.provideDmsFrontendRuntime(app, runtime);
  return runtime;
}

export const TextBoundary = defineComponent({
  props: {
    label: String,
    title: String,
    description: String,
  },
  setup:
    (props, { slots }) =>
    () =>
      h("div", [
        props.label,
        props.title,
        props.description,
        slots.default?.(),
        slots.description?.(),
        slots.leading?.(),
      ]),
});

export function registerTextBoundaries(app: App) {
  app.component("DmsCardPanel", Card);
  app.component("DmsLink", engine.DmsLink);
  app.component(
    "UButton",
    defineComponent({
      props: { label: String },
      setup:
        (props, { slots }) =>
        () =>
          h("button", [props.label, slots.default?.()]),
    }),
  );
  for (const name of ["UAlert", "UBadge", "UIcon", "USkeleton"])
    app.component(name, TextBoundary);
}

export function mountExtra(
  component: Component,
  props: Parameters<typeof createApp>[1],
) {
  const root = document.createElement("div");
  const app = createApp(component, props);
  provideExtraRuntime(app);
  registerTextBoundaries(app);
  app.mount(root);
  return { app, root };
}

export const plainSpaces = (text: string) =>
  text.replace(/[\u00A0\u202F]/g, " ");

export function installApexDom() {
  stubObservers();
  Object.defineProperty(SVGElement.prototype, "getBBox", {
    configurable: true,
    value() {
      return { x: 0, y: 0, width: 50, height: 20 };
    },
  });
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(
    () => new DOMRect(0, 0, 600, 300),
  );
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(600);
  vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(300);
}

export function spyApexChartRect(
  svgWidth: () => number,
  hostWidth: number,
  height = 300,
): void {
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(
    function (this: Element) {
      return new DOMRect(
        0,
        0,
        this.matches("svg.apexcharts-svg") ? svgWidth() : hostWidth,
        height,
      );
    },
  );
}
