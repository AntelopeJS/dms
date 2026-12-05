// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type App, createApp, defineComponent, h, shallowRef } from "vue";
import {
  type BlockPreviewEmbed,
  useBlockPreviewEmbed,
} from "../layers/dms-ui/app/entries/composables/block-preview/useBlockPreviewEmbed";
import {
  PREVIEW_CHANNEL,
  type PreviewNode,
} from "../layers/dms-ui/app/entries/utils/blockPreview";

let app: App | undefined;
let embed: BlockPreviewEmbed;

class FakeResizeObserver {
  observe(): void {}
  disconnect(): void {}
}

/** Mounts the embed side of `/dms-preview` as the frame of `flags` kind. */
function mount(
  flags: { isMockupFrame?: boolean; isMockupPage?: boolean } = {},
) {
  app?.unmount();
  const host = document.createElement("div");
  document.body.append(host);
  app = createApp(
    defineComponent({
      setup() {
        const root = shallowRef<HTMLElement | null>(null);
        embed = useBlockPreviewEmbed({
          root,
          initialState: undefined,
          setLocale: () => undefined,
          ...flags,
        });
        return () => h("div", { ref: root });
      },
    }),
  );
  app.mount(host);
}

/** Posts `tree` as a render from the frame's parent window, sent from `origin`. */
function renderFrom(origin: string, tree: PreviewNode[]): void {
  window.dispatchEvent(
    new MessageEvent("message", {
      data: { channel: PREVIEW_CHANNEL, type: "render", tree },
      source: window.parent,
      origin,
    }),
  );
}

const REAL: PreviewNode & { id: string } = {
  id: "plans",
  componentName: "dms-table-view",
  options: { fetchUrl: "/dms/pages/settings/workspace/billing/plans/rows" },
  live: {
    page: "settings.workspace.billing",
    api: "/dms/pages/settings/workspace/billing",
    key: "plans",
  },
};

/** What the frame holds of `REAL` once its mark is taken off. */
const UNMARKED = {
  id: "plans",
  componentName: "dms-table-view",
  options: REAL.options,
};

beforeEach(() => {
  vi.stubGlobal("ResizeObserver", FakeResizeObserver);
  Object.defineProperty(window, "parent", {
    value: { postMessage: vi.fn() },
    configurable: true,
  });
});

afterEach(() => {
  app?.unmount();
  app = undefined;
  Object.defineProperty(window, "parent", {
    value: window,
    configurable: true,
  });
  vi.unstubAllGlobals();
});

describe("a real block of a registered page in an embedded preview", () => {
  it("is drawn from a render the dashboard's own window posts into a frame of the viewer, the page view's or the Overview's (fails when the viewer's own render loses its real blocks)", () => {
    mount({ isMockupPage: true, isMockupFrame: true });
    renderFrom(window.location.origin, [REAL]);
    expect(embed.tree.value).toEqual([REAL]);

    mount({ isMockupFrame: true });
    renderFrom(window.location.origin, [REAL]);
    expect(embed.tree.value).toEqual([REAL]);
  });

  it("is drawn from no render of another origin, however the frame is marked, and the rest of that tree is drawn as it is (fails when an embedding page can mount a component by name with the options it chooses)", () => {
    mount({ isMockupPage: true, isMockupFrame: true });

    renderFrom("https://docs.example", [REAL, { type: "KpiCard" }]);

    expect(embed.tree.value).toEqual([UNMARKED, { type: "KpiCard" }]);
  });

  it("is drawn from a render that names no origin, nor into a frame that is no viewer's (fails when an empty origin is taken for the dashboard's, or a docs embed accepts the viewer's render)", () => {
    mount({ isMockupFrame: true });
    renderFrom("", [REAL]);
    expect(embed.tree.value).toEqual([UNMARKED]);

    mount();
    renderFrom(window.location.origin, [REAL]);
    expect(embed.tree.value).toEqual([UNMARKED]);
  });
});
