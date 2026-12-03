// @vitest-environment jsdom
import { computed, ref } from "vue";
import { afterEach, describe, expect, it } from "vitest";
import {
  captureKey,
  claimCaptureUpload,
  clearMockupCaptures,
  hasSeededCaptures,
  isCapturePersisted,
  holdsMockupCaptures,
  keepMockupCaptures,
  mockupCaptures,
  pageCapture,
  parseSeededCaptures,
  seedPageCaptures,
  storePageCapture,
} from "../layers/dms-ui/app/entries/utils/mockupCaptures";
import {
  deleteMockup,
  renameMockup,
} from "../layers/dms-ui/app/entries/mockups/manage";
import type { PreviewTheme } from "../layers/dms-ui/app/entries/utils/blockPreview";
import type { MockupPageState } from "../layers/dms-ui/app/entries/utils/mockup";
import { mockupPage, VIEWER_LOCALE } from "./helpers/mockup-runtime";
import { stubObjectUrls } from "./helpers/object-urls";

const urls = stubObjectUrls();
const image = (name: string) => new Blob([name], { type: "image/webp" });
const keyOf = (
  page: MockupPageState,
  realData: boolean,
  locale = VIEWER_LOCALE,
  scheme: PreviewTheme = "light",
) => captureKey(page, realData, locale, {}, scheme);

afterEach(() => {
  document.documentElement.classList.remove("dark");
  clearMockupCaptures("demo");
  clearMockupCaptures("other");
});

describe("the key of a page's capture", () => {
  const page = mockupPage({ id: "orders" });

  it("is the same for the same page and another for a page that draws another way (fails when an edit of the page, its theme, the canvas's scheme, Real data or the CSS variables keeps the old image current)", () => {
    const key = keyOf(page, false);

    expect(keyOf({ ...page }, false)).toBe(key);
    expect(
      keyOf(
        { ...page, tree: [{ type: "KpiCard", options: { title: "Edited" } }] },
        false,
      ),
    ).not.toBe(key);
    expect(
      keyOf({ ...page, options: { ...page.options, theme: "light" } }, false),
    ).not.toBe(key);
    expect(keyOf({ ...page, title: "Renamed" }, false)).not.toBe(key);
    expect(keyOf(page, true)).not.toBe(key);
    expect(
      captureKey(
        page,
        false,
        VIEWER_LOCALE,
        { light: { "--ui-bg": "#000" } },
        "light",
      ),
    ).not.toBe(key);
    const unthemed = {
      ...page,
      options: { ...page.options, theme: undefined },
    };
    expect(keyOf(unthemed, false, VIEWER_LOCALE, "dark")).not.toBe(
      keyOf(unthemed, false, VIEWER_LOCALE, "light"),
    );
  });

  it("follows the canvas's scheme for a page that names no theme, in a computed that read it, so a capture of the other scheme is never current (fails when the scheme is read once and the key stays the light one after the switch to dark)", () => {
    const unthemed = { ...page, options: { locale: "fr" } };
    const scheme = ref<PreviewTheme>("light");
    const key = computed(() =>
      keyOf(unthemed, false, VIEWER_LOCALE, scheme.value),
    );
    const light = key.value;

    scheme.value = "dark";
    const dark = key.value;
    scheme.value = "light";

    expect(dark).not.toBe(light);
    expect(key.value).toBe(light);
  });

  it("keeps the page's own theme whatever the canvas shows (fails when a page pinned to light is keyed by the canvas's dark)", () => {
    const pinned = { ...page, options: { theme: "light" as const } };

    expect(keyOf(pinned, false, VIEWER_LOCALE, "dark")).toBe(
      keyOf(pinned, false, VIEWER_LOCALE, "light"),
    );
  });

  it("changes with the route of the page's fixture batch, whose digest is the rows it draws and which its tree never holds (fails when editing a fixture's rows keeps the old image current)", () => {
    const rows = {
      ...page,
      fixtures: "/api/mockup/demo/pages/orders/fixtures?v=a1",
    };

    expect(keyOf({ ...rows }, false)).toBe(keyOf(rows, false));
    expect(
      keyOf(
        { ...rows, fixtures: "/api/mockup/demo/pages/orders/fixtures?v=b2" },
        false,
      ),
    ).not.toBe(keyOf(rows, false));
    expect(keyOf(rows, false)).not.toBe(keyOf(page, false));
  });

  it("changes with the language the viewer is shown in for a page that names no locale, which the frame then follows, and with no language for a page that names its own (fails when a viewer in another language takes the image of the first as current, or a page's own locale follows the viewer)", () => {
    const unnamed = { ...page, options: { theme: "dark" } };

    expect(keyOf(unnamed, false, "fr-FR")).not.toBe(
      keyOf(unnamed, false, "en-GB"),
    );
    expect(keyOf(unnamed, false, "fr-FR")).toBe(keyOf(unnamed, false, "fr-FR"));
    expect(keyOf(page, false, "fr-FR")).toBe(keyOf(page, false, "en-GB"));
  });

  it("reads the live tree of a page on real data, and the fixtures' otherwise (fails when Real data draws the sample tree, or the sample drawing follows the live tree)", () => {
    const live = {
      ...page,
      realTree: [{ type: "KpiCard", options: { title: "Live" } }],
    };
    const edited = {
      ...page,
      realTree: [{ type: "KpiCard", options: { title: "Edited live" } }],
    };

    expect(keyOf(edited, true)).not.toBe(keyOf(live, true));
    expect(keyOf(edited, false)).toBe(keyOf(live, false));
  });

  it("is a short name in the alphabet the server keeps it by, however large the page (fails when the key is the page's whole render)", () => {
    const large = {
      ...page,
      tree: Array.from({ length: 200 }, (_, index) => ({
        type: "KpiCard",
        options: { title: `KPI ${index}` },
      })),
    };

    expect(keyOf(large, false)).toMatch(/^[\w.~-]{1,128}$/);
    expect(keyOf(large, false)).not.toBe(keyOf(page, false));
  });
});

describe("the captures the server held", () => {
  const SRC = "data:image/webp;base64,AAAA";
  const BLOCK = { path: "block-0", rect: { x: 0, y: 0, width: 4, height: 2 } };

  it("reads each page's key, image, height and blocks as the server sent them (fails when a field is dropped or read from another one, which draws a page at the wrong height or without its pins)", () => {
    const seeded = parseSeededCaptures({
      home: { key: "k1", src: SRC, height: 900, blocks: [BLOCK] },
      orders: { key: "k2", src: SRC },
    });

    expect(seeded.get("home")).toEqual({
      key: "k1",
      url: SRC,
      height: 900,
      blocks: [BLOCK],
    });
    expect(seeded.get("orders")).toEqual({ key: "k2", url: SRC });
  });

  it("leaves out a page whose key, image or blocks are not what the server sends, so it is drawn live (fails when a guard checks the top level alone)", () => {
    const seeded = parseSeededCaptures({
      noKey: { src: SRC },
      numericKey: { key: 4, src: SRC },
      remote: { key: "k", src: "https://example.test/a.webp" },
      script: { key: "k", src: "javascript:alert(1)" },
      svg: { key: "k", src: "data:image/svg+xml;base64,AAAA" },
      badBlock: { key: "k", src: SRC, blocks: [{ path: "b", rect: { x: 0 } }] },
      notAList: { key: "k", src: SRC, blocks: "none" },
      good: { key: "k", src: SRC },
    });

    expect([...seeded.keys()]).toEqual(["good"]);
    expect(parseSeededCaptures("nothing").size).toBe(0);
    expect(parseSeededCaptures([]).size).toBe(0);
  });

  it("keeps a capture this browser took, which a read that comes later never replaces, and takes the server's for the other pages (fails when the seed overwrites the store)", () => {
    storePageCapture("demo", "home", "mine", image("mine"));

    seedPageCaptures(
      "demo",
      new Map([
        ["home", { key: "theirs", url: SRC }],
        ["orders", { key: "k2", url: SRC }],
      ]),
    );

    expect(pageCapture("demo", "home")?.key).toBe("mine");
    expect(pageCapture("demo", "orders")).toEqual({ key: "k2", url: SRC });
    expect(hasSeededCaptures("demo")).toBe(true);
    expect(isCapturePersisted("demo", "orders", "k2")).toBe(true);
    expect(isCapturePersisted("demo", "home", "mine")).toBe(false);
  });

  it("forgets what it held of a mockup when its captures are cleared, so the next viewer reads the server's again (fails when clearing keeps the seeded flag or the record of what the server holds)", () => {
    seedPageCaptures("demo", new Map([["home", { key: "k", url: SRC }]]));

    clearMockupCaptures("demo");

    expect(hasSeededCaptures("demo")).toBe(false);
    expect(isCapturePersisted("demo", "home", "k")).toBe(false);
  });
});

describe("the captures of a mockup", () => {
  it("keeps the capture of a page by mockup and page id, a mockup's pages apart from another's (fails when two mockups share a page id's image)", () => {
    storePageCapture("demo", "p1", "k1", image("demo"));
    storePageCapture("other", "p1", "k9", image("other"));

    expect(pageCapture("demo", "p1")).toEqual({
      key: "k1",
      url: "blob:test-1",
    });
    expect(pageCapture("other", "p1")).toEqual({
      key: "k9",
      url: "blob:test-2",
    });
    expect(pageCapture("demo", "p2")).toBeUndefined();
  });

  it("releases the image a new capture replaces, and replaces the whole map so a reader sees the change (fails when the old URLs pile up or the map is edited in place)", () => {
    const store = mockupCaptures("demo");
    storePageCapture("demo", "p1", "k1", image("first"));
    const before = store.value;

    storePageCapture("demo", "p1", "k2", image("second"));

    expect(store.value).not.toBe(before);
    expect(before.get("p1")?.key).toBe("k1");
    expect(store.value.get("p1")).toEqual({ key: "k2", url: "blob:test-2" });
    expect(urls.revoked).toEqual(["blob:test-1"]);
  });

  it("releases every image of a mockup when it is cleared, and no other mockup's (fails when clearing leaks the URLs or reaches another mockup)", () => {
    storePageCapture("demo", "p1", "k", image("a"));
    storePageCapture("demo", "p2", "k", image("b"));
    storePageCapture("other", "p1", "k", image("c"));

    clearMockupCaptures("demo");

    expect(urls.revoked.sort()).toEqual(["blob:test-1", "blob:test-2"]);
    expect(pageCapture("demo", "p1")).toBeUndefined();
    expect(pageCapture("other", "p1")?.url).toBe("blob:test-3");
  });
});

describe("the captures of a mockup that is deleted or renamed", () => {
  it("are released with the mockup, and a rename of the title alone keeps them (fails when the images of a mockup that is gone stay in memory, or a title change drops them)", async () => {
    storePageCapture("demo", "p1", "k", image("a"));
    storePageCapture("other", "p1", "k", image("b"));

    await renameMockup(async () => ({ name: "demo" }), "demo", {
      title: "Demo",
    });
    expect(pageCapture("demo", "p1")?.url).toBe("blob:test-1");

    await renameMockup(async () => ({ name: "demo-2" }), "demo", {
      name: "demo-2",
    });
    expect(pageCapture("demo", "p1")).toBeUndefined();

    await deleteMockup(async () => ({}), "other");
    expect(pageCapture("other", "p1")).toBeUndefined();
    expect(urls.revoked.sort()).toEqual(["blob:test-1", "blob:test-2"]);
  });
});

describe("the captures of the mockups a list still names", () => {
  it("releases the captures and the upload claim of every mockup the list leaves out, and keeps those it names (fails when a vanished mockup keeps its URLs, or a listed one loses them)", () => {
    storePageCapture("demo", "p1", "k", image("a"));
    storePageCapture("demo", "p2", "k", image("b"));
    storePageCapture("other", "p1", "k", image("c"));
    claimCaptureUpload("demo", "p1", "k");

    keepMockupCaptures(["other"]);

    expect(urls.revoked.sort()).toEqual(["blob:test-1", "blob:test-2"]);
    expect(pageCapture("demo", "p1")).toBeUndefined();
    expect(pageCapture("demo", "p2")).toBeUndefined();
    expect(pageCapture("other", "p1")?.url).toBe("blob:test-3");
    expect(claimCaptureUpload("demo", "p1", "k")).toBe(true);
  });

  it("forgets the upload claim of a mockup that holds no capture, and keeps a listed one's (fails when only the images are swept)", () => {
    claimCaptureUpload("demo", "p1", "k");
    claimCaptureUpload("other", "p1", "k");

    keepMockupCaptures(["other"]);

    expect(claimCaptureUpload("demo", "p1", "k")).toBe(true);
    expect(claimCaptureUpload("other", "p1", "k")).toBe(false);
  });

  it("tells whether this tab holds a capture of any mockup (fails when an empty store counts as holding, or a held one does not)", () => {
    expect(holdsMockupCaptures()).toBe(false);

    storePageCapture("demo", "p1", "k", image("a"));
    expect(holdsMockupCaptures()).toBe(true);

    clearMockupCaptures("demo");
    expect(holdsMockupCaptures()).toBe(false);
  });
});
