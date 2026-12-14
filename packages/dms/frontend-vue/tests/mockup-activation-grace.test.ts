// @vitest-environment jsdom
import { createApp, defineComponent, nextTick, ref } from "vue";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  useMockupActivation,
  type MockupActivation,
} from "../layers/dms-ui/app/entries/composables/block-preview/useMockupActivation";

const SCOPE = "page-b";
const GRACE_MS = 2_000;
const DOCUMENT = "/dms-preview?mockup=page";

let unmount: () => void = () => undefined;

async function openPage(): Promise<MockupActivation> {
  let activation: MockupActivation | undefined;
  const app = createApp(
    defineComponent({
      setup() {
        activation = useMockupActivation({
          scope: ref<string | undefined>(SCOPE),
          document: ref(DOCUMENT),
          capture: ref(undefined),
          isRequested: ref(true),
          isSettled: ref(true),
          isObscured: ref(false),
        });
        return () => null;
      },
    }),
  );
  app.mount(document.createElement("div"));
  unmount = () => app.unmount();
  await nextTick();
  if (!activation) throw new Error("the activation did not mount");
  return activation;
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  unmount();
  vi.useRealTimers();
});

describe("the frame shown without an acknowledgment", () => {
  it("keeps the frame hidden while its render waits for the page's data, however long, so the page drawn before never shows under the page opened (fails when the grace starts when the page opens)", async () => {
    const activation = await openPage();

    await vi.advanceTimersByTimeAsync(GRACE_MS * 3);

    expect(activation.isFrameShown.value).toBe(false);
  });

  it("shows the frame once it was handed the render and kept silent for the grace (fails when a frame that never acknowledges stays hidden for good)", async () => {
    const activation = await openPage();
    await vi.advanceTimersByTimeAsync(GRACE_MS * 3);

    activation.posted(SCOPE);
    await vi.advanceTimersByTimeAsync(GRACE_MS - 1);
    expect(activation.isFrameShown.value).toBe(false);
    await vi.advanceTimersByTimeAsync(1);

    expect(activation.isFrameShown.value).toBe(true);
  });

  it("starts no grace for the render of another page than the one opened (fails when a late post of the page before uncovers the page opened)", async () => {
    const activation = await openPage();

    activation.posted("page-a");
    await vi.advanceTimersByTimeAsync(GRACE_MS * 2);

    expect(activation.isFrameShown.value).toBe(false);
  });
});

describe("the grace of a swap", () => {
  it("applies to a page swapped in while another is drawn, ending the swap once the render was handed and the frame kept silent (fails when only a page rendered from the Overview has a grace)", async () => {
    const scope = ref<string | undefined>("page-a");
    let activation: MockupActivation | undefined;
    const app = createApp(
      defineComponent({
        setup() {
          activation = useMockupActivation({
            scope,
            document: ref(DOCUMENT),
            capture: ref(undefined),
            isRequested: ref(true),
            isSettled: ref(true),
            isObscured: ref(false),
          });
          return () => null;
        },
      }),
    );
    app.mount(document.createElement("div"));
    unmount = () => app.unmount();
    await nextTick();
    if (!activation) throw new Error("the activation did not mount");
    activation.acknowledge("page-a");
    scope.value = "page-b";
    await nextTick();

    expect(activation.phase.value).toBe("swapping");
    expect(activation.isFrameShown.value).toBe(true);

    activation.posted("page-b");
    await vi.advanceTimersByTimeAsync(GRACE_MS);

    expect(activation.phase.value).toBe("drawn");
  });

  it("ends a swap whose render is never handed to the frame, as when the page's fixtures cannot be read, and keeps the page before unclickable until then (fails when the page before stays on screen and takes clicks for good)", async () => {
    const scope = ref<string | undefined>("page-a");
    let activation: MockupActivation | undefined;
    const app = createApp(
      defineComponent({
        setup() {
          activation = useMockupActivation({
            scope,
            document: ref(DOCUMENT),
            capture: ref(undefined),
            isRequested: ref(true),
            isSettled: ref(true),
            isObscured: ref(false),
          });
          return () => null;
        },
      }),
    );
    app.mount(document.createElement("div"));
    unmount = () => app.unmount();
    await nextTick();
    if (!activation) throw new Error("the activation did not mount");
    activation.acknowledge("page-a");
    await nextTick();
    expect(activation.isFrameInteractive.value).toBe(true);
    scope.value = "page-b";
    await nextTick();

    expect(activation.phase.value).toBe("swapping");
    expect(activation.isFrameInteractive.value).toBe(false);
    expect(activation.frameClass.value).toContain("pointer-events-none");
    expect(activation.frameClass.value).toContain("opacity-100");
    await vi.advanceTimersByTimeAsync(GRACE_MS);

    expect(activation.phase.value).toBe("drawn");
    expect(activation.isFrameInteractive.value).toBe(true);
    expect(activation.frameClass.value).not.toContain("pointer-events-none");
  });
});
