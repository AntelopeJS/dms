// @vitest-environment jsdom
import { createHead } from "@unhead/vue/client";
import {
  createApp,
  defineAsyncComponent,
  defineComponent,
  h,
  nextTick,
  type App,
  type Component,
  type FunctionalComponent,
} from "vue";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import SidePanelHost from "../layers/dms-layout/app/entries/components/layout/SidePanelHost";
import { registerSidePanel } from "../layers/dms-ui/app/composables/useAppSidePanels";
import { useSidePanel } from "../layers/dms-ui/app/composables/useSidePanel";
import { engine } from "./helpers/api-data-runtime";
import {
  installShellRuntime,
  registerShellUi,
} from "./helpers/live-shell-runtime";

const DESKTOP_QUERY = "(min-width: 1024px)";

let app: App | undefined;
let disposeRuntime: () => void;

const PanelBody = defineComponent({
  setup: () => () => h("section", { "data-panel-body": "" }, "Assistant"),
});

/** Nuxt UI's dashboard panel: it draws its header, body and footer slots. */
const Panel: FunctionalComponent = (_, { slots }) =>
  h("div", { "data-page-panel": "" }, [
    slots.header?.(),
    h("div", { "data-body": "" }, slots.body?.()),
    slots.footer?.(),
  ]);

async function flushPromises(): Promise<void> {
  for (let round = 0; round < 4; round += 1) {
    await new Promise((resolve) => setTimeout(resolve));
    await nextTick();
  }
}

beforeEach(async () => {
  disposeRuntime = await installShellRuntime();
  engine.useDmsCookie<unknown>("dms-side-panel").value = null;
  engine.useDmsState<{ _id: string } | null>("dms-user", () => null).value = {
    _id: "panel-user",
  };
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: query === DESKTOP_QUERY,
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
});

afterEach(() => {
  app?.unmount();
  app = undefined;
  document.body.innerHTML = "";
  document.documentElement.removeAttribute("style");
  disposeRuntime();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("side panel host while its component loads", () => {
  it("shows a loading status while the panel's component loads, then the panel (fails when a stalled load leaves the panel empty and silent)", async () => {
    let load!: (component: Component) => void;
    const loading = new Promise<Component>((resolve) => {
      load = resolve;
    });
    registerSidePanel({ id: "slow", component: "SlowSidePanel" });
    const host = document.createElement("div");
    document.body.append(host);
    app = createApp({ render: () => h(SidePanelHost) }).use(createHead());
    registerShellUi(app);
    app.component("UDashboardPanel", Panel);
    app.component(
      "SlowSidePanel",
      defineAsyncComponent(() => loading),
    );
    app.mount(host);

    useSidePanel("slow").open();
    await flushPromises();
    const aside = () => host.querySelector("[data-dms-side-panel]");
    expect(aside()?.querySelector('[role="status"]')?.textContent).toContain(
      "dms.a11y.loading",
    );
    expect(aside()?.querySelector("[data-panel-body]")).toBeNull();

    load(PanelBody);
    await flushPromises();
    expect(aside()?.querySelector('[role="status"]')).toBeNull();
    expect(aside()?.querySelector("[data-panel-body]")).not.toBeNull();
  });
});
