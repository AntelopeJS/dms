// @vitest-environment jsdom
import {
  createApp,
  defineComponent,
  h,
  nextTick,
  onMounted,
  Suspense,
  type App,
  type Component,
} from "vue";
import { afterEach, describe, expect, it } from "vitest";
import { lazyComponent } from "../lazy-component";

let app: App | undefined;
let host: HTMLElement | undefined;

afterEach(() => {
  app?.unmount();
  host?.remove();
  app = undefined;
  host = undefined;
  window.history.replaceState(null, "", "/");
});

/** Mounts a page under the app's `<Suspense>` with a lazy block whose file never arrives, and says whether the page's `onMounted` ran. */
async function pageMountsWithUnarrivedBlock(): Promise<boolean> {
  const Block = lazyComponent(() => new Promise(() => undefined));
  let isMounted = false;
  const Page = defineComponent({
    setup() {
      onMounted(() => {
        isMounted = true;
      });
      return () => h("div", [h(Block)]);
    },
  });
  host = document.createElement("div");
  document.body.append(host);
  app = createApp({
    render: () => h(Suspense, null, { default: () => h(Page) }),
  });
  app.mount(host);
  await nextTick();
  return isMounted;
}

describe("a registered lazy component", () => {
  it("holds its page's mount until its file has arrived (fails when a dashboard page stops waiting for its blocks)", async () => {
    expect(await pageMountsWithUnarrivedBlock()).toBe(false);
  });

  it("does not hold the mount of a /dms-preview frame, so the frame announces itself before its heaviest block's file arrives (fails when the docs playground waits for every block of the tree before going live)", async () => {
    window.history.replaceState(null, "", "/dms-preview");

    expect(await pageMountsWithUnarrivedBlock()).toBe(true);
  });
});

/** Mounts a lazy block whose file arrives when `arrive` is called, in the document at `path`. */
async function mountLazyBlock(path: string) {
  window.history.replaceState(null, "", path);
  let release: (module: { default: Component }) => void = () => undefined;
  const Block = lazyComponent(
    () =>
      new Promise((resolve) => {
        release = resolve;
      }),
  );
  host = document.createElement("div");
  document.body.append(host);
  app = createApp({ render: () => h("div", [h(Block)]) });
  app.mount(host);
  await nextTick();
  const mounted = host;
  return {
    isBusy: () => mounted.querySelector('[aria-busy="true"]') !== null,
    arrive: async () => {
      release({ default: () => h("p", "Block") });
      await new Promise((resolve) => setTimeout(resolve, 0));
    },
    text: () => mounted.textContent,
  };
}

describe("the place of a lazy block whose file is still loading", () => {
  it("is marked busy in a /dms-preview frame until the file arrives, so the capture of the frame waits for the block (fails when a frame is drawn without the blocks that were still loading)", async () => {
    const block = await mountLazyBlock("/dms-preview");

    expect(block.isBusy()).toBe(true);
    expect(block.text()).toBe("");

    await block.arrive();

    expect(block.isBusy()).toBe(false);
    expect(block.text()).toBe("Block");
  });

  it("is left unmarked in a dashboard page, which has no capture to hold (fails when a busy mark is added to every page of the dashboard)", async () => {
    const block = await mountLazyBlock("/");

    expect(block.isBusy()).toBe(false);
  });
});
