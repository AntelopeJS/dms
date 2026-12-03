// @vitest-environment jsdom
import {
  createApp,
  defineComponent,
  h,
  nextTick,
  onMounted,
  Suspense,
  type App,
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
