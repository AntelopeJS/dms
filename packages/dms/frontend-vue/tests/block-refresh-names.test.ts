// @vitest-environment jsdom
/**
 * A refresh may name the blocks it reloads (`.refreshName()` on the block):
 * those read again, the rest of the page is left alone. The blocks are drawn
 * by the real `RecursiveComponent` from a page's serialized components.
 *
 * @packageDocumentation
 */
import { computed, createApp, defineComponent, h, provide, ref } from "vue";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { useRealDataEngine } from "./fixtures/dataEngine";
import {
  BlockFunctions,
  onPageBlocksRefresh,
  refreshPageBlocks,
} from "../layers/dms-ui/app/utils/blockRefresh";
import { setCurrentPageLive } from "../layers/dms-ui/app/entries/composables/live/currentPageLive";
import { createPageLiveController } from "../layers/dms-ui/app/entries/composables/live/pageLiveController";
import type { ComponentChild } from "#dms-core/app/types/page";

const requests: string[] = [];
vi.stubGlobal("useAuthFetch", () => ({
  $authFetch: async (url: string) => {
    requests.push(url);
    return { value: requests.length };
  },
}));
vi.stubGlobal("useDmsRoute", () => ({ path: "/", query: {} }));
vi.stubGlobal("ref", ref);
vi.stubGlobal("computed", computed);
vi.stubGlobal("provide", provide);
vi.stubGlobal("markRaw", <T>(value: T) => value);
vi.stubGlobal("useI18n", () => ({ t: (key: string) => key }));
vi.stubGlobal("useTranslation", () => ({ processI18n: (key: string) => key }));

const { useChartFetch } =
  await import("../layers/dms-ui/app/composables/chart/useChartFetch");
const { useDefinedFunctions } =
  await import("../layers/dms-core/app/composables/functions/useDefinedFunction");
vi.stubGlobal("useDefinedFunctions", useDefinedFunctions);
const { registerBlockFunctions } =
  await import("../layers/dms-ui/app/entries/composables/blocks/registerBlockFunctions");
const { default: RecursiveComponent } =
  await import("../layers/dms-ui/app/components/RecursiveComponent.vue");
const { resolveComponentChildren } =
  await import("../layers/dms-ui/app/utils/componentTree");

const Block = defineComponent({
  props: { fetchUrl: { type: String, default: undefined } },
  setup(props, { slots }) {
    useChartFetch({ fetchUrl: props.fetchUrl });
    return () => h("div", slots.default?.());
  },
});

const SETTLE_MS = 250;
const settle = () => new Promise((resolve) => setTimeout(resolve, SETTLE_MS));

const cleanups: Array<() => void> = [];

const block = (id: string, refreshName?: string): ComponentChild => ({
  id,
  component: { componentName: "Block", options: { fetchUrl: id }, refreshName },
});

async function mountPage(...children: ComponentChild[]) {
  const app = createApp({
    render: () =>
      resolveComponentChildren(children).map((component) =>
        h(RecursiveComponent, {
          component,
          pageId: "page",
          componentId: component.id,
        }),
      ),
  });
  app.component("DmsRecursiveComponent", RecursiveComponent);
  app.mount(document.createElement("div"));
  cleanups.push(() => app.unmount());
  await settle();
  requests.length = 0;
}

const threeBlocks = () =>
  mountPage(block("/facts", "facts"), block("/totals", "sales"), {
    id: "card",
    component: {
      componentName: "Block",
      children: [block("/orders", "sales")],
    },
  });

beforeEach(() => {
  useRealDataEngine();
  vi.stubGlobal("resolveDmsComponent", () => Block);
});

afterEach(() => {
  cleanups.splice(0).forEach((clean) => clean());
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

it("reads the named block again, and nothing else of the page", async () => {
  await threeBlocks();
  const pageListener = vi.fn();
  cleanups.push(onPageBlocksRefresh(pageListener));

  await refreshPageBlocks("facts");
  await settle();

  expect(requests).toEqual(["/facts"]);
  expect(pageListener).not.toHaveBeenCalled();
});

it("reads every block that shares a name, wherever it sits", async () => {
  await threeBlocks();
  await refreshPageBlocks(["sales"]);
  expect(requests).toEqual(["/totals", "/orders"]);
});

it("does not hand a container's name down to the blocks inside it", async () => {
  await mountPage({
    id: "card",
    component: {
      componentName: "Block",
      options: { fetchUrl: "/card" },
      refreshName: "card",
      children: [block("/inside")],
    },
  });
  await refreshPageBlocks("card");
  expect(requests).toEqual(["/card"]);
});

it("reads the blocks a REFRESH_PAGE watch names in its params", async () => {
  registerBlockFunctions();
  await threeBlocks();
  const run = useDefinedFunctions().getFunction(BlockFunctions.REFRESH_PAGE);
  await run?.({ params: { blocks: "facts" } });
  expect(requests).toEqual(["/facts"]);

  requests.length = 0;
  await run?.({});
  expect(requests).toEqual(["/facts", "/totals", "/orders"]);
});

it("reads the whole page when it is given no name", async () => {
  await threeBlocks();
  await refreshPageBlocks([]);
  expect(requests).toEqual(["/facts", "/totals", "/orders"]);

  requests.length = 0;
  const button = document.createElement("button");
  button.addEventListener("click", refreshPageBlocks);
  button.click();
  await settle();
  expect(requests).toEqual(["/facts", "/totals", "/orders"]);
});

it("warns in development of a name no mounted block has", async () => {
  await threeBlocks();
  const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
  await refreshPageBlocks(["facts", "gone"]);
  await settle();
  expect(requests).toEqual(["/facts"]);
  expect(warn).toHaveBeenCalledTimes(1);
  expect(warn).toHaveBeenCalledWith(
    '[dms] No block on this page to refresh under the name "gone". ' +
      'Names on this page: "facts", "sales". ' +
      "In production the whole page would reload.",
  );
});

it("reads the whole page once in production for a name no mounted block has", async () => {
  vi.stubEnv("DEV", false);
  await threeBlocks();
  const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
  await refreshPageBlocks(["facts", "gone"]);
  await settle();
  expect(requests).toEqual(["/facts", "/totals", "/orders"]);
  expect(warn).not.toHaveBeenCalled();
});

it("forgets the name of a block that left the page", async () => {
  vi.stubEnv("DEV", false);
  await mountPage(block("/facts", "facts"));
  cleanups.splice(0).forEach((clean) => clean());
  await mountPage(block("/totals", "sales"));
  await refreshPageBlocks("facts");
  expect(requests).toEqual(["/totals"]);
});

it("reads the named block while the page is paused", async () => {
  const live = createPageLiveController("page", { maxRate: 60 });
  setCurrentPageLive(live);
  cleanups.push(() => {
    setCurrentPageLive(null);
    live.dispose();
  });
  await threeBlocks();
  live.pause();
  await refreshPageBlocks("facts");
  expect(requests).toEqual(["/facts"]);
  expect(live.isPaused.value).toBe(true);
});
