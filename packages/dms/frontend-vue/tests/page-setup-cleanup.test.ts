// @vitest-environment jsdom
import { createHead } from "@unhead/vue/client";
import { createApp, h, Suspense, type App } from "vue";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import CatchAllPage from "../layers/dms-layout/app/pages/[...slug].vue";
import type { PageSetupContext } from "../layers/dms-layout/app/types/page-setup";
import { engine } from "./helpers/api-data-runtime";
import { installShellRuntime } from "./helpers/live-shell-runtime";

const PATH = "/orders";
const SETUP_ID = "test.pages.OrdersSetup";
const FORM = "form";
const SAVED = "saved";

let app: App | undefined;
let disposeRuntime: () => void;
let finishLoading: () => void;
const cleanup = vi.fn();
const onSaved = vi.fn();
const started = vi.fn();

/** A setup function that loads something before it subscribes and answers its cleanup. */
async function registerLoadingSetup(): Promise<void> {
  const { useDefinedFunctions } =
    await import("../layers/dms-core/app/composables/functions/useDefinedFunction");
  const loading = new Promise<void>((resolve) => (finishLoading = resolve));
  useDefinedFunctions().registerFunction(
    SETUP_ID,
    async (context: PageSetupContext) => {
      started();
      await loading;
      context.on(FORM, SAVED, onSaved);
      return cleanup;
    },
  );
}

async function openPage(): Promise<void> {
  app = createApp(() =>
    h(Suspense, null, { default: () => h(CatchAllPage) }),
  ).use(createHead());
  app.config.globalProperties.$t = (key: string) => key;
  app.mount(document.createElement("div"));
  await vi.waitFor(() => expect(started).toHaveBeenCalledOnce());
}

function leavePage(): void {
  app?.unmount();
  app = undefined;
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

const save = () =>
  window.dispatchEvent(
    new CustomEvent(SAVED, { detail: { component: FORM, data: "order-1" } }),
  );

beforeEach(async () => {
  vi.clearAllMocks();
  disposeRuntime = await installShellRuntime(PATH);
  engine.useDmsState("dms-siteLayout").value = {
    pages: {
      [PATH]: {
        fullId: "orders",
        hasAccess: true,
        layoutUrl: PATH,
        setupId: SETUP_ID,
      },
    },
    categories: {},
  };
  engine.useDmsState("dms-pageLayouts").value = {
    [PATH]: { layout: { options: {} }, components: {} },
  };
  await registerLoadingSetup();
});

afterEach(() => {
  leavePage();
  disposeRuntime();
  vi.unstubAllGlobals();
});

it("listens while the page is open, and cleans the page setup up when it is left", async () => {
  await openPage();
  finishLoading();
  await settle();
  save();
  expect(onSaved).toHaveBeenCalledExactlyOnceWith("order-1");

  leavePage();
  save();
  expect(cleanup).toHaveBeenCalledOnce();
  expect(onSaved).toHaveBeenCalledOnce();
});

it("cleans up a page setup that finishes after the page was left", async () => {
  await openPage();
  leavePage();
  finishLoading();
  await settle();
  save();

  expect(onSaved).not.toHaveBeenCalled();
  expect(cleanup).toHaveBeenCalledOnce();
});
