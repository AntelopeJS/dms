// @vitest-environment jsdom
import {
  createHead as createClientHead,
  renderDOMHead,
} from "@unhead/vue/client";
import { createHead as createServerHead } from "@unhead/vue/server";
import {
  createSSRApp,
  defineAsyncComponent,
  defineComponent,
  h,
  nextTick,
  type App,
  type Component,
  type FunctionalComponent,
} from "vue";
import { renderToString } from "vue/server-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import DashboardFrame from "../layers/dms-layout/app/entries/components/layout/DashboardFrame";
import MockupLayout from "../layers/dms-layout/app/custom-layouts/MockupLayout.vue";
import SidePanelHost from "../layers/dms-layout/app/entries/components/layout/SidePanelHost";
import { SIDE_PANEL_COOKIE } from "../layers/dms-ui/app/entries/composables/layout/sidePanelState";
import {
  registerSidePanel,
  unregisterSidePanel,
} from "../layers/dms-ui/app/composables/useAppSidePanels";
import {
  installShellRuntime,
  registerShellUi,
} from "./helpers/live-shell-runtime";
import { engine } from "./helpers/api-data-runtime";

const PANEL_ID = "assistant";
const PANEL_COMPONENT = "AssistantBody";
const WIDTH = 500;
const WIDTH_VARIABLE = "--dms-side-panel-width";

let app: App | undefined;
let head: ReturnType<typeof createClientHead> | undefined;
let disposeRuntime: () => void;

const Group: FunctionalComponent = (_, { attrs, slots }) =>
  h("div", { ...attrs, "data-group": "" }, slots.default?.());

const Panel: FunctionalComponent = (_, { slots }) =>
  h("div", [slots.header?.(), slots.body?.(), slots.footer?.()]);

function withStubs(target: App): App {
  registerShellUi(target);
  target.component("UDashboardGroup", Group);
  target.component("UDashboardPanel", Panel);
  target.component("UContainer", (_, { slots }) => h("div", slots.default?.()));
  target.component("DmsAppWidgetsDock", () => null);
  target.component(PANEL_COMPONENT, () => h("section", "Assistant"));
  return target;
}

/**
 * The app runtime's shape: the host is an async component, so it hydrates
 * once its loader answered, after a module that withdraws its panel from a
 * client plugin has run.
 */
function appRoot(loaded: Promise<void>, frame: Component) {
  const LazyHost = defineAsyncComponent(() => loaded.then(() => SidePanelHost));
  return defineComponent({
    render: () => [h(LazyHost), h(frame, () => h("article", "home"))],
  });
}

async function hydrateAfterWithdrawal(frame: Component): Promise<{
  container: HTMLElement;
  warnings: string[];
}> {
  const markup = await renderToString(
    withStubs(createSSRApp(appRoot(Promise.resolve(), frame))).use(
      createServerHead(),
    ),
  );
  expect(markup).toContain("data-dms-side-panel");
  unregisterSidePanel(PANEL_ID);

  const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
  const container = document.createElement("div");
  container.innerHTML = markup;
  document.body.append(container);
  let loadHost: () => void = () => undefined;
  head = createClientHead();
  app = withStubs(
    createSSRApp(
      appRoot(new Promise<void>((resolve) => (loadHost = resolve)), frame),
    ),
  ).use(head);
  app.mount(container);
  loadHost();
  await new Promise((resolve) => setTimeout(resolve));
  await nextTick();
  await renderDOMHead(head);
  return {
    container,
    warnings: warn.mock.calls.map((call) => String(call[0])),
  };
}

beforeEach(async () => {
  disposeRuntime = await installShellRuntime();
  engine.useDmsState<{ _id: string } | null>("dms-user", () => null).value = {
    _id: "panel-user",
  };
  engine.useDmsCookie<unknown>(SIDE_PANEL_COOKIE).value = {
    openId: PANEL_ID,
    widths: { [PANEL_ID]: WIDTH },
  };
  registerSidePanel({ id: PANEL_ID, component: PANEL_COMPONENT });
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: true,
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
});

afterEach(() => {
  app?.unmount();
  app = undefined;
  head = undefined;
  document.body.innerHTML = "";
  document.documentElement.removeAttribute("style");
  disposeRuntime();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const FRAMES: [string, Component][] = [
  ["the dashboard", DashboardFrame],
  ["the mockup page", MockupLayout],
];

describe.each(FRAMES)(
  "a side panel the registry drops while the browser hydrates %s",
  (_, frame) => {
    it("hydrates the panel and the frame's room as the server drew them (fails when the host and the frame read the registry as it is now: a hydration mismatch on the panel's node and on the frame's width)", async () => {
      const { warnings } = await hydrateAfterWithdrawal(frame);
      expect(warnings.filter((line) => /hydration/i.test(line))).toEqual([]);
    });

    it("then follows the registry: the panel and the room it kept go away", async () => {
      const { container } = await hydrateAfterWithdrawal(frame);
      expect(container.querySelector("[data-dms-side-panel]")).toBeNull();
      expect(
        container
          .querySelector<HTMLElement>("[data-group]")
          ?.style.getPropertyValue(WIDTH_VARIABLE),
      ).toBe("");
    });
  },
);
