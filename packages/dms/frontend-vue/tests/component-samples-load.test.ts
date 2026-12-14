// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { createApp, nextTick, ref, type App } from "vue";
import { useComponentSamples } from "../layers/dms-ui/app/entries/composables/block-preview/useComponentSamples";

let app: App | undefined;

function mountSamples(isOpen = ref(false)) {
  const authFetch = vi.fn(async (url: string) =>
    url.endsWith("/schema/samples") ? { samples: [] } : {},
  );
  vi.stubGlobal("useAuthFetch", () => ({ $authFetch: authFetch }));
  const host = document.createElement("div");
  app = createApp({
    setup() {
      useComponentSamples(isOpen);
      return () => null;
    },
  });
  app.mount(host);
  return { authFetch, isOpen };
}

afterEach(() => {
  app?.unmount();
  vi.unstubAllGlobals();
});

describe("the samples of the block cards", () => {
  it("reads nothing while the editor shows another mode, and both answers once the Design system tab first shows (fails when an editor opened on Pages pays for the samples)", async () => {
    const { authFetch, isOpen } = mountSamples();
    await nextTick();
    expect(authFetch).not.toHaveBeenCalled();

    isOpen.value = true;
    await nextTick();
    expect(authFetch.mock.calls.map(([url]) => url)).toEqual([
      "/api/mockup/schema/samples",
      "/api/block-preview/types",
    ]);

    isOpen.value = false;
    await nextTick();
    isOpen.value = true;
    await nextTick();
    expect(authFetch).toHaveBeenCalledTimes(2);
  });
});
