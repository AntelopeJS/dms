// @vitest-environment jsdom
/**
 * The room a frame keeps for a rail its module declared with `railWidth`:
 * free from the server's render, so the rail, which the browser draws after
 * the page, moves nothing.
 *
 * @packageDocumentation
 */
import {
  createHead as createClientHead,
  renderDOMHead,
} from "@unhead/vue/client";
import {
  createHead as createServerHead,
  renderSSRHead,
} from "@unhead/vue/server";
import { createApp, createSSRApp, defineComponent, h, type App } from "vue";
import { renderToString } from "vue/server-renderer";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { useSidePanelRoom } from "../layers/dms-ui/app/entries/composables/layout/sidePanelState";
import {
  registerSidePanel,
  unregisterSidePanel,
} from "../layers/dms-ui/app/composables/useAppSidePanels";
import { useSidePanel } from "../layers/dms-ui/app/composables/useSidePanel";
import { installShellRuntime } from "./helpers/live-shell-runtime";
import { engine } from "./helpers/api-data-runtime";
import { FOLD_RAIL_WIDTH, mountFoldedRail } from "./helpers/side-rail";

const PANEL_ID = "assistant";
const RAIL_VARIABLE = "--dms-side-rail-width";

let app: App | undefined;
let disposeRuntime: () => void;

const Frame = defineComponent({
  setup() {
    const { vars } = useSidePanelRoom({ fallbackTop: "3rem" });
    return () => h("main", { style: vars.value });
  },
});

const register = (railWidth: number) =>
  registerSidePanel({ id: PANEL_ID, component: "AssistantBody", railWidth });

/** The room in the HTML the server sends. */
async function servedRoom(): Promise<string | undefined> {
  const head = createServerHead();
  await renderToString(createSSRApp(Frame).use(head));
  const { htmlAttrs } = await renderSSRHead(head);
  return new RegExp(`${RAIL_VARIABLE}:([^;"]+)`).exec(htmlAttrs)?.[1];
}

/** Mounts the frame; the result settles the page, then reads the room it keeps. */
function mountFrame(): () => Promise<string> {
  const head = createClientHead();
  app = createApp(Frame).use(head);
  app.mount(document.body.appendChild(document.createElement("div")));
  return async () => {
    await new Promise((resolve) => setTimeout(resolve));
    await renderDOMHead(head);
    return document.documentElement.style.getPropertyValue(RAIL_VARIABLE);
  };
}

beforeEach(async () => {
  disposeRuntime = await installShellRuntime();
  engine.useDmsState<{ _id: string } | null>("dms-user", () => null).value = {
    _id: "panel-user",
  };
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

it("keeps the declared width free until the rail is drawn, then its measured width (fails when the page narrows once the rail mounts, or keeps the declared width beside a narrower rail)", async () => {
  const declared = FOLD_RAIL_WIDTH + 8;
  register(declared);
  expect(await servedRoom()).toBe(`${declared}px`);

  const room = mountFrame();
  expect(await room()).toBe(`${declared}px`);
  mountFoldedRail();
  expect(await room()).toBe(`${FOLD_RAIL_WIDTH}px`);
});

it("keeps none beside the open panel, for a withdrawn panel or a signed-out visitor (fails when the page is served too narrow where no rail comes)", async () => {
  register(FOLD_RAIL_WIDTH);
  useSidePanel(PANEL_ID).open();
  expect(await servedRoom()).toBe("0px");

  useSidePanel(PANEL_ID).close();
  expect(await servedRoom()).toBe(`${FOLD_RAIL_WIDTH}px`);
  unregisterSidePanel(PANEL_ID);
  expect(await servedRoom()).toBe("0px");

  register(FOLD_RAIL_WIDTH);
  engine.useDmsUserSession().user.value = null;
  expect(await servedRoom()).toBe("0px");
});

it("gives the declared room back in the browser when its panel opens or is withdrawn before any rail is drawn (fails when the server's room outlives its panel)", async () => {
  register(FOLD_RAIL_WIDTH);
  const room = mountFrame();
  expect(await room()).toBe(`${FOLD_RAIL_WIDTH}px`);

  useSidePanel(PANEL_ID).open();
  expect(await room()).toBe("0px");
  useSidePanel(PANEL_ID).close();
  expect(await room()).toBe(`${FOLD_RAIL_WIDTH}px`);

  unregisterSidePanel(PANEL_ID);
  expect(await room()).toBe("0px");
});
