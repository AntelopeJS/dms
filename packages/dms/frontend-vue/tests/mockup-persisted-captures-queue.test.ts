// @vitest-environment jsdom
import { createApp, defineComponent, nextTick } from "vue";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  type PersistedCaptures,
  usePersistedCaptures,
} from "../layers/dms-ui/app/entries/composables/block-preview/usePersistedCaptures";
import { clearMockupCaptures } from "../layers/dms-ui/app/entries/utils/mockupCaptures";

interface Put {
  url: string;
  key: string;
  finish: () => void;
}

const puts: Put[] = [];

function authFetch(
  url: string,
  init?: { method?: string; body?: { key: string } },
) {
  if (init?.method !== "PUT") return Promise.resolve({});
  return new Promise<{ stored: true }>((resolve) => {
    puts.push({
      url,
      key: init.body?.key ?? "",
      finish: () => resolve({ stored: true }),
    });
  });
}

function mountCaptures() {
  vi.stubGlobal("useAuthFetch", () => ({ $authFetch: authFetch }));
  let captures: PersistedCaptures | undefined;
  const app = createApp(
    defineComponent({
      setup() {
        captures = usePersistedCaptures("demo");
        return () => null;
      },
    }),
  );
  app.mount(document.createElement("div"));
  if (!captures) throw new Error("The component set nothing up");
  return { captures, unmount: () => app.unmount() };
}

async function settle(): Promise<void> {
  for (let turn = 0; turn < 10; turn += 1) {
    await nextTick();
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
}

const image = (text: string) => new Blob([text], { type: "image/webp" });

afterEach(() => {
  puts.length = 0;
  clearMockupCaptures("demo");
  vi.unstubAllGlobals();
});

describe("the captures a viewer sends the server", () => {
  it("sends the newer capture of a page taken while the older one was being sent (fails when a page recaptured during its send keeps its old image on the server)", async () => {
    const { captures, unmount } = mountCaptures();
    captures.send("p1", "light", "old", image("old"), {});
    await vi.waitFor(() => expect(puts).toHaveLength(1));

    captures.send("p1", "light", "new", image("new"), {});
    puts[0]?.finish();
    await settle();

    expect(puts.map(({ key }) => key)).toEqual(["old", "new"]);
    unmount();
  });

  it.each([
    ["after the edited page's was kept", true],
    ["while the edited page's is being sent", false],
  ])(
    "sends the capture of a page put back as it was, taken %s (fails when a key the server held once counts as held for good)",
    async (_when, isEditKept) => {
      const { captures, unmount } = mountCaptures();
      captures.send("p1", "light", "before", image("before"), {});
      await vi.waitFor(() => expect(puts).toHaveLength(1));
      puts[0]?.finish();
      await settle();
      captures.send("p1", "light", "edited", image("edited"), {});
      await vi.waitFor(() => expect(puts).toHaveLength(2));
      if (isEditKept) puts[1]?.finish();
      await settle();

      captures.send("p1", "light", "before", image("before"), {});
      puts[1]?.finish();
      await settle();

      expect(puts.map(({ key }) => key)).toEqual([
        "before",
        "edited",
        "before",
      ]);
      unmount();
    },
  );

  it("sends the capture of each scheme of a page, the second never replacing the first still waiting (fails when the queue is keyed by page alone, so the dark capture drops the light one)", async () => {
    const { captures, unmount } = mountCaptures();
    captures.send("p1", "light", "kl", image("light"), {});
    await vi.waitFor(() => expect(puts).toHaveLength(1));

    captures.send("p1", "dark", "kd", image("dark"), {});
    puts[0]?.finish();
    await settle();

    expect(puts.map(({ key }) => key)).toEqual(["kl", "kd"]);
    unmount();
  });
});
