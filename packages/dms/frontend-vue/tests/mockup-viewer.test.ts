// @vitest-environment jsdom
import { defined } from "./helpers/defined";
import { MENU_ITEM, menuItem } from "./helpers/mockup-menu";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "vue";
import { ULink } from "./helpers/mockup-ui-stand-ins";
import {
  parseMockupState,
  specPointerFor,
} from "../layers/dms-ui/app/entries/utils/mockup";
import {
  FakeMockupFeed,
  flush,
  mockupPage,
  mockupState,
  mountViewer,
  rendered,
  stubMockupRuntime,
  type MountedViewer,
} from "./helpers/mockup-runtime";

let viewer: MountedViewer | undefined;

afterEach(() => {
  viewer?.unmount();
  viewer = undefined;
  vi.unstubAllGlobals();
});

const REVENUE = { type: "KpiCard", options: { title: "Revenue" } };
const MARGIN = { type: "KpiCard", options: { title: "Margin" } };

const TWO_PAGES = mockupState({
  pages: [
    mockupPage({ tree: [REVENUE] }),
    mockupPage({
      id: "settings",
      title: "Settings",
      options: { theme: "light" },
      tree: [MARGIN],
    }),
  ],
});

describe("live render", () => {
  beforeEach(() => {
    stubMockupRuntime();
  });

  it("follows the mockup's events on a feed of the realtime connection, naming its viewer (fails when it opens a stream of its own)", async () => {
    viewer = await mountViewer();
    const { stream } = viewer;
    expect(stream.url).toBe("http://backend/api/mockup/demo/events/feed");
    expect(stream.viewer).toMatch(/^[0-9a-f-]{36}$/);
  });

  it("posts the page's tree, theme and locale on each state, leaving the iframe alone", async () => {
    viewer = await mountViewer();
    const { iframe, posted, publish, say } = viewer;
    const src = iframe.getAttribute("src");
    await publish(
      "state",
      mockupState({ pages: [mockupPage({ tree: [REVENUE] })] }),
    );
    await say({ type: "ready" });
    expect(rendered(posted).at(-1)).toMatchObject({
      tree: [REVENUE],
      theme: "dark",
      locale: "fr",
    });

    await publish(
      "state",
      mockupState({
        revision: 2,
        pages: [mockupPage({ tree: [REVENUE, MARGIN] })],
      }),
    );
    expect(rendered(posted).at(-1)?.tree).toEqual([REVENUE, MARGIN]);
    expect(rendered(posted)).toHaveLength(2);
    expect(viewer.host.querySelector("iframe")).toBe(iframe);
    expect(iframe.getAttribute("src")).toBe(src);
    expect(src).toBe("/dms-preview?fixtures=only&frame=page");
  });

  it("sends each page's padding, padded when the page says nothing", async () => {
    viewer = await mountViewer();
    const { posted, publish, say } = viewer;
    await say({ type: "ready" });
    await publish(
      "state",
      mockupState({
        pages: [mockupPage({ options: { theme: "dark", padding: false } })],
      }),
    );
    expect(rendered(posted).at(-1)?.padding).toBe(false);

    await publish("state", mockupState({ revision: 2, pages: [mockupPage()] }));
    expect(rendered(posted).at(-1)?.padding).toBe(true);
  });

  it("holds a state that arrives before the preview is ready, then draws it", async () => {
    viewer = await mountViewer();
    await viewer.publish("state", mockupState());
    expect(viewer.posted).toEqual([]);
    await viewer.say({ type: "ready" });
    expect(rendered(viewer.posted)).toHaveLength(1);
  });

  it("answers a preview that reloaded and says ready again", async () => {
    viewer = await mountViewer();
    await viewer.publish("state", mockupState());
    await viewer.say({ type: "ready" });
    await viewer.say({ type: "ready" });
    expect(rendered(viewer.posted)).toHaveLength(2);
  });

  it("ignores a state that is not a compiled mockup and keeps the last good one", async () => {
    viewer = await mountViewer();
    await viewer.publish("state", mockupState());
    await viewer.say({ type: "ready" });
    await viewer.publish("state", { name: "demo", revision: 2, pages: "oops" });
    expect(rendered(viewer.posted)).toHaveLength(1);
    expect(viewer.host.textContent).not.toContain("dms.mockup.waiting");
  });

  it("ignores a preview message that does not come from its iframe", async () => {
    viewer = await mountViewer();
    await viewer.publish("state", mockupState());
    window.dispatchEvent(
      new MessageEvent("message", {
        data: { channel: "dms-preview", type: "ready" },
        source: window,
      }),
    );
    await flush();
    expect(viewer.posted).toEqual([]);
  });

  it("closes the stream when the viewer goes", async () => {
    viewer = await mountViewer();
    const { stream } = viewer;
    viewer.unmount();
    viewer = undefined;
    expect(stream.isClosed).toBe(true);
  });
});

describe("pages, width and size", () => {
  it("draws the mockup's pages as the preview's sidebar, in spec order (fails when the sidebar lists no pages or marks none current)", async () => {
    stubMockupRuntime();
    viewer = await mountViewer();
    await viewer.publish("state", TWO_PAGES);
    await viewer.say({ type: "ready" });
    expect(rendered(viewer.posted).at(-1)?.navigation).toEqual({
      title: "demo",
      sections: [
        {
          items: [
            { id: "orders", label: "Orders", icon: undefined },
            { id: "settings", label: "Settings", icon: undefined },
          ],
        },
      ],
      active: "orders",
      editable: true,
    });
  });

  it("draws each page's own icon in the sidebar, the default for a page without one, the first page included (fails when a page loses its own icon or the first page takes another)", async () => {
    stubMockupRuntime();
    viewer = await mountViewer();
    await viewer.publish(
      "state",
      mockupState({
        pages: [
          mockupPage({ id: "overview", title: "Overview" }),
          mockupPage({ id: "orders", title: "Orders", icon: "i-ph-receipt" }),
          mockupPage({ id: "notes", title: "Notes" }),
        ],
      }),
    );
    await viewer.say({ type: "ready" });
    expect(rendered(viewer.posted).at(-1)?.navigation?.sections).toEqual([
      {
        items: [
          { id: "overview", label: "Overview", icon: undefined },
          { id: "orders", label: "Orders", icon: "i-ph-receipt" },
          { id: "notes", label: "Notes", icon: undefined },
        ],
      },
    ]);
  });

  it("draws the page the sidebar picks, with that page's theme (fails when a sidebar click switches nothing)", async () => {
    stubMockupRuntime();
    viewer = await mountViewer();
    await viewer.publish("state", TWO_PAGES);
    await viewer.say({ type: "ready" });
    await viewer.say({ type: "navigate", id: "settings" });
    expect(rendered(viewer.posted).at(-1)).toMatchObject({
      tree: [MARGIN],
      theme: "light",
      navigation: { active: "settings" },
    });
  });

  it("opens the page and the width the URL names", async () => {
    stubMockupRuntime({
      query: { name: "demo", page: "settings", width: "mobile" },
    });
    viewer = await mountViewer();
    await viewer.publish("state", TWO_PAGES);
    await viewer.say({ type: "ready" });
    expect(rendered(viewer.posted).at(-1)?.tree).toEqual([MARGIN]);
    expect(viewer.iframe.style.width).toBe("390px");
  });

  it("falls back to the first page and the desktop width for names it does not know", async () => {
    stubMockupRuntime({
      query: { name: "demo", page: "gone", width: "tablet" },
    });
    viewer = await mountViewer();
    await viewer.publish("state", TWO_PAGES);
    await viewer.say({ type: "ready" });
    expect(rendered(viewer.posted).at(-1)?.tree).toEqual([REVENUE]);
    expect(viewer.iframe.style.width).toBe("1280px");
  });

  it("switches the frame between desktop and mobile width", async () => {
    stubMockupRuntime();
    viewer = await mountViewer();
    await viewer.publish("state", TWO_PAGES);
    defined(menuItem(viewer.host, MENU_ITEM.mobile)).click();
    await flush();
    expect(viewer.iframe.style.width).toBe("390px");
  });

  it("follows the height the preview reports, never below a floor", async () => {
    stubMockupRuntime();
    viewer = await mountViewer();
    await viewer.publish("state", TWO_PAGES);
    await viewer.say({ type: "resize", height: 910 });
    expect(viewer.iframe.style.height).toBe("910px");
    await viewer.say({ type: "resize", height: 12 });
    expect(viewer.iframe.style.height).toBe("240px");
  });
});

const UNREADABLE_JSON = {
  path: "",
  message: "Unreadable JSON",
  title: "The spec is not valid JSON",
  hint: "Fix the syntax of the file",
};

const REQUIRED_TITLE = {
  path: "/pages/0/tree/1/options/title",
  message: "Required",
  title: 'Wrong kind of value for "title"',
  hint: "Write the kind of value it takes",
};

describe("issues", () => {
  it("lists each issue with its path and message, and counts them", async () => {
    stubMockupRuntime();
    viewer = await mountViewer();
    await viewer.publish(
      "state",
      mockupState({
        issues: [REQUIRED_TITLE, UNREADABLE_JSON],
      }),
    );
    const rows = [
      ...viewer.host.querySelectorAll("[data-dms-mockup-issue]"),
    ].map((row) => row.textContent?.replace(/\s+/g, " ").trim());
    expect(rows).toEqual([
      "/pages/0/tree/1/options/title Required",
      "/ Unreadable JSON",
    ]);
    expect(
      viewer.host.querySelector("[data-dms-mockup-health]")?.textContent,
    ).toContain("2");
    expect(
      viewer.host.querySelectorAll('[data-dms-mockup-problem="error"]'),
    ).toHaveLength(2);
  });

  it("lists each warning apart from the issues, as a warning row of the Problems group beside the error rows, and Health counts both (fails when the viewer drops the warnings or lists them as errors, or Health leaves them out)", async () => {
    stubMockupRuntime();
    viewer = await mountViewer();
    await viewer.publish(
      "state",
      mockupState({
        issues: [UNREADABLE_JSON],
        warnings: [
          {
            path: "/pages/0/tree/0/options/to",
            message: 'KpiCard does not know the key "to"',
            title: 'KpiCard does not know the key "to"',
            hint: "Remove the key",
          },
        ],
      }),
    );
    const { host } = viewer;
    const text = (selector: string) =>
      [...host.querySelectorAll(selector)].map((row) =>
        row.textContent?.replace(/\s+/g, " ").trim(),
      );
    expect(text("[data-dms-mockup-issue]")).toEqual(["/ Unreadable JSON"]);
    expect(text("[data-dms-mockup-warning]")).toEqual([
      '/pages/0/tree/0/options/to KpiCard does not know the key "to"',
    ]);
    expect(
      viewer.host.querySelector("[data-dms-mockup-health]")?.textContent,
    ).toContain("2");
    expect(
      host.querySelectorAll('[data-dms-mockup-problem="error"]'),
    ).toHaveLength(1);
    expect(
      host.querySelectorAll('[data-dms-mockup-problem="warning"]'),
    ).toHaveLength(1);
  });
});

describe("the problems of the top bar", () => {
  it("counts the warnings in Health alone, with no second badge beside it, colours Health by the worst it holds, and puts a red dot on the menu button for errors, an amber one for warnings alone, and none for a clean spec, with the Problems group only while there are problems (fails when a warnings badge still shows next to Health, the top bar ignores the warnings, Health stays green over an issue, warnings turn the dot red, errors hide behind warnings, or a clean spec keeps a dot)", async () => {
    stubMockupRuntime();
    viewer = await mountViewer();
    const count = (kind: "health" | "warning-count") =>
      viewer?.host
        .querySelector(`[data-dms-mockup-${kind}]`)
        ?.textContent?.trim();
    const dot = () =>
      viewer?.host
        .querySelector("[data-dms-mockup-problem-dot]")
        ?.getAttribute("data-dms-mockup-problem-dot");
    const group = () => viewer?.host.querySelector("[data-menu-label]");
    const warning = {
      path: "/pages/0/tree/0/options/to",
      message: 'KpiCard does not know the key "to"',
      title: 'KpiCard does not know the key "to"',
      hint: "Remove the key",
    };

    const color = () =>
      viewer?.host
        .querySelector("[data-dms-mockup-health]")
        ?.getAttribute("color");

    await viewer.publish(
      "state",
      mockupState({ warnings: [warning, { ...warning, path: "/pages/1" }] }),
    );
    expect(count("health")).toContain("2");
    expect(count("warning-count")).toBeUndefined();
    expect(color()).toBe("warning");
    expect(dot()).toBe("warning");
    expect(group()?.textContent).toBe("dms.mockup.problems");
    expect(group()?.getAttribute("data-menu-badge")).toBe(
      "dms.mockup.problems_warnings 2",
    );

    await viewer.publish(
      "state",
      mockupState({
        revision: 2,
        issues: [UNREADABLE_JSON],
        warnings: [warning],
      }),
    );
    expect(dot()).toBe("error");

    await viewer.publish("state", mockupState({ revision: 3 }));
    expect(count("health")).toContain("0");
    expect(count("warning-count")).toBeUndefined();
    expect(color()).toBe("success");
    expect(dot()).toBeUndefined();
    expect(group()).toBeNull();
  });

  it("refuses a state whose warnings are not issues (fails when a malformed warning reaches the panel)", () => {
    const bad = {
      ...mockupState(),
      warnings: [{ path: 0, message: "x", title: "x", hint: "x" }],
    };
    expect(parseMockupState(bad)).toBeUndefined();
  });

  it("refuses a state whose warning has no title or hint (fails when the menu can draw a row from the agent's sentence)", () => {
    const warning = { path: "/pages/0", message: "x", fix: "y" };
    expect(
      parseMockupState({ ...mockupState(), warnings: [warning] }),
    ).toBeUndefined();
  });
});

describe("without a name", () => {
  it("lists the mockups as links to their viewers and opens no stream", async () => {
    stubMockupRuntime({
      query: {},
      mockups: [
        { name: "order-desk", title: "Order desk", pages: 2 },
        { name: "login", pages: 1 },
      ],
    });
    const { default: MockupViewer } =
      await import("../layers/dms-ui/app/components/block-preview/MockupViewer.vue");
    const host = document.createElement("div");
    const app = createApp(MockupViewer);
    app.component("ULink", ULink);
    app.mount(host);
    await flush();
    const links = [...host.querySelectorAll("a[data-dms-mockup-link]")].map(
      (link) => [link.textContent?.trim(), link.getAttribute("href")],
    );
    app.unmount();
    expect(links).toEqual([
      ["Order desk", "/mockup?name=order-desk"],
      ["login", "/mockup?name=login"],
    ]);
    expect(FakeMockupFeed.instances).toEqual([]);
  });
});

describe("layout path to spec pointer", () => {
  const page = mockupPage({
    paths: {
      "block-0": "/pages/0/tree/0",
      "block-1.kpi": "/pages/0/tree/1/children/0",
    },
  });

  it("maps a layout path to the pointer the compiler recorded for it", () => {
    expect(specPointerFor(page, "block-1.kpi")).toBe(
      "/pages/0/tree/1/children/0",
    );
    expect(specPointerFor(page, "block-0")).toBe("/pages/0/tree/0");
  });

  it("answers nothing for a path the tree has no node at, inherited names included", () => {
    expect(specPointerFor(page, "block-9")).toBeUndefined();
    expect(specPointerFor(page, "constructor")).toBeUndefined();
    expect(specPointerFor(page, "__proto__")).toBeUndefined();
  });

  it("refuses a state whose paths hold something other than pointers", () => {
    const bad = {
      ...mockupState(),
      pages: [{ ...page, paths: { "block-0": 3 } }],
    };
    expect(parseMockupState(bad)).toBeUndefined();
    expect(parseMockupState(mockupState())).toMatchObject({ name: "demo" });
  });
});

describe("a generated form page's state", () => {
  const stateOf = (generated: boolean) => ({
    ...mockupState(),
    pages: [{ ...mockupPage(), generated }],
  });

  it("keeps the flag of a page the mockup drew itself and refuses any other value (fails when the state is refused or the flag dropped)", () => {
    expect(parseMockupState(stateOf(true))?.pages[0]).toMatchObject({
      generated: true,
    });
    expect(parseMockupState(stateOf(false))).toBeUndefined();
  });
});

describe("one viewer", () => {
  it("goes back to the mockups from the top bar (fails when the viewer is a dead end)", async () => {
    stubMockupRuntime();
    viewer = await mountViewer();
    expect(
      viewer.host.querySelector("[data-dms-mockup-back]")?.getAttribute("to"),
    ).toBe("/mockups");
  });

  it("selects the clicked block for editing even from a URL that still says ?mode=comment (fails when a stale mode opens a comment box)", async () => {
    stubMockupRuntime({ query: { name: "demo", mode: "comment" } });
    viewer = await mountViewer();
    await viewer.publish("state", mockupState());
    await viewer.say({ type: "ready" });
    await viewer.say({ type: "select", path: "block-0" });
    await viewer.say({
      type: "layout",
      blocks: [
        { path: "block-0", rect: { x: 0, y: 0, width: 200, height: 80 } },
      ],
    });
    expect(viewer.host.querySelector("[data-dms-mockup-selection]")).not.toBe(
      null,
    );
    expect(viewer.host.querySelector("textarea")).toBeNull();
  });

  it("says why the spec does not read in place of the wait, with no page drawn (fails when a spec too large to read shows the AI writing)", async () => {
    stubMockupRuntime();
    viewer = await mountViewer();
    const reason = "mockups/demo/spec.json is larger than 8388608 bytes";
    await viewer.publish(
      "state",
      mockupState({
        pages: [],
        issues: [{ ...UNREADABLE_JSON, message: reason }],
        specUnreadable: reason,
      }),
    );
    const empty = viewer.host.querySelector("[data-dms-mockup-empty]");
    expect(
      empty?.querySelector("[data-dms-mockup-unreadable]")?.textContent?.trim(),
    ).toBe(reason);
    expect(empty?.textContent).not.toContain("dms.mockup.writing");
  });

  it("says the AI is writing the mockup while its spec has no page, then draws the first page it writes (fails when an empty spec shows nothing)", async () => {
    stubMockupRuntime();
    viewer = await mountViewer();
    await viewer.publish("state", mockupState({ pages: [] }));
    expect(
      viewer.host.querySelector("[data-dms-mockup-empty]")?.textContent,
    ).toContain("dms.mockup.writing");

    await viewer.publish("state", mockupState({ revision: 2 }));
    await viewer.say({ type: "ready" });
    expect(viewer.host.querySelector("[data-dms-mockup-empty]")).toBeNull();
    expect(rendered(viewer.posted).at(-1)?.tree).toEqual([
      { type: "KpiCard", options: { title: "Revenue" } },
    ]);
  });
});

describe("switching mockup", () => {
  it("opens the event stream of the mockup the URL's name moves to", async () => {
    const { route } = stubMockupRuntime();
    viewer = await mountViewer();
    const { stream } = viewer;
    route.query = { name: "other" };
    await flush();
    expect(stream.isClosed).toBe(true);
    const urls = FakeMockupFeed.instances.map((source) => source.url);
    expect(urls.at(-1)).toMatch(/\/api\/mockup\/other\/events\/feed$/);
  });
});
