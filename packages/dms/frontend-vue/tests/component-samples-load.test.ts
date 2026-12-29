// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { createApp, createSSRApp, nextTick, ref, type App } from "vue";
import { renderToString } from "vue/server-renderer";
import { answerFetchLocally } from "../layers/dms-core/app/utils/localFetchAnswers";
import { useComponentSamples } from "../layers/dms-ui/app/entries/composables/block-preview/useComponentSamples";

let app: App | undefined;

function mountRead(
  read: () => Promise<{ samples: object[] }>,
  isOpen = ref(true),
) {
  const authFetch = vi.fn((url: string) =>
    url.endsWith("/schema/samples") ? read() : Promise.resolve({}),
  );
  vi.stubGlobal("useAuthFetch", () => ({ $authFetch: authFetch }));
  let found: ReturnType<typeof useComponentSamples> | undefined;
  app = createApp({
    setup() {
      found = useComponentSamples(isOpen);
      return () => null;
    },
  });
  app.mount(document.createElement("div"));
  return {
    authFetch,
    isOpen,
    cards: () => [...(found?.byCard.value.keys() ?? [])],
    tabsOf: (card: string) =>
      found?.byCard.value.get(card)?.map(({ id }) => id),
  };
}

afterEach(() => {
  app?.unmount();
  vi.unstubAllGlobals();
});

describe("the samples of the block cards", () => {
  it("reads nothing while the editor shows another mode, and both answers once the Design system tab first shows (fails when an editor opened on Pages pays for the samples)", async () => {
    const { authFetch, isOpen } = mountRead(
      async () => ({ samples: [] }),
      ref(false),
    );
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

  it("reads nothing before mount during a server render even when open", async () => {
    const authFetch = vi.fn(() => Promise.resolve({ samples: [] }));
    vi.stubGlobal("useAuthFetch", () => ({ $authFetch: authFetch }));
    const ssr = createSSRApp({
      setup() {
        useComponentSamples(ref(true));
        return () => null;
      },
    });
    await renderToString(ssr);
    expect(authFetch).not.toHaveBeenCalled();
  });

  it("groups the tabs of a card in the order they came, and leaves a loading tab's fixtures unanswered while every other tab's are answered (fails when the tabs are keyed by type alone, or by a bare name a block type and a component share, or a loading tab's rows are answered and it never shows loading)", async () => {
    const base = "/api/mockup/component-samples/pages";
    const tab = (id: string, page: string, calls: number, loading?: true) => ({
      kind: "block",
      type: "Guard",
      id,
      label: id,
      ...(loading && { loading }),
      tree: {
        type: "Guard",
        options: { fetchUrl: `${base}/${page}/fixtures/usage` },
      },
      fixtures: { [`${base}/${page}/fixtures/usage`]: { calls } },
    });
    const { cards, tabsOf } = mountRead(async () => ({
      samples: [
        tab("default", "guard", 12),
        tab("loading", "guard-2", 0, true),
      ],
    }));
    await vi.waitFor(() => expect(cards()).toHaveLength(1));

    expect(tabsOf("block:Guard")).toEqual(["default", "loading"]);
    await expect(
      answerFetchLocally(`${base}/guard/fixtures/usage`, undefined),
    ).resolves.toEqual({ calls: 12 });
    const loading = answerFetchLocally(
      `${base}/guard-2/fixtures/usage`,
      undefined,
    );
    expect(loading).toBeInstanceOf(Promise);
    await expect(
      Promise.race([loading, Promise.resolve("still pending")]),
    ).resolves.toBe("still pending");
  });

  it("keeps a block type's tabs and a module component's of the same name under two cards (fails when the tabs are keyed by the bare name, so the component's tab joins the block's list or replaces it)", async () => {
    const tab = { id: "default", tree: { type: "Card" }, fixtures: {} };
    const { cards, tabsOf } = mountRead(async () => ({
      samples: [
        { ...tab, kind: "block", type: "Card" },
        { ...tab, kind: "component", component: "Card", id: "own" },
      ],
    }));
    await vi.waitFor(() => expect(cards()).toHaveLength(2));

    expect(tabsOf("block:Card")).toEqual(["default"]);
    expect(tabsOf("component:Card")).toEqual(["own"]);
  });
});

describe("the samples when their read does not go through", () => {
  const ROUTE = "/api/mockup/component-samples/pages/guard/fixtures/usage";
  const SAMPLES = {
    samples: [
      {
        kind: "block",
        type: "Guard",
        id: "default",
        tree: { type: "Guard", options: { fetchUrl: ROUTE } },
        fixtures: { [ROUTE]: { calls: 12 } },
      },
    ],
  };

  it("reads them again the next time the tab shows (fails when one failed read leaves every card without a preview until a reload)", async () => {
    const read = vi
      .fn<() => Promise<typeof SAMPLES>>()
      .mockRejectedValueOnce(new Error("502"))
      .mockResolvedValue(SAMPLES);
    const { isOpen, cards } = mountRead(read);
    await new Promise((resolve) => setTimeout(resolve));
    expect(cards()).toEqual([]);

    isOpen.value = false;
    await nextTick();
    isOpen.value = true;
    await vi.waitFor(() => expect(cards()).toEqual(["block:Guard"]));
  });

  it("answers no request once the viewer was left while they loaded (fails when the answerer is installed after the unmount, where nothing removes it)", async () => {
    let answer: (samples: typeof SAMPLES) => void = () => undefined;
    mountRead(() => new Promise((resolve) => (answer = resolve)));
    await nextTick();
    app?.unmount();
    app = undefined;
    answer(SAMPLES);
    await new Promise((resolve) => setTimeout(resolve));
    expect(answerFetchLocally(ROUTE, undefined)).toBeUndefined();
  });
});
