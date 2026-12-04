// @vitest-environment jsdom
import { computed, nextTick } from "vue";
import { afterEach, describe, expect, it } from "vitest";
import {
  captureKey,
  claimCaptureUpload,
  findCapture,
  clearMockupCaptures,
  hasSeededCaptures,
  isCapturePersisted,
  holdsMockupCaptures,
  keepMockupCaptures,
  mockupCaptures,
  pageCapture,
  parseSeededCaptures,
  seedPageCaptures,
  shownCapture,
  storePageCapture,
  type PageCapture,
} from "../layers/dms-ui/app/entries/utils/mockupCaptures";
import {
  deleteMockup,
  renameMockup,
} from "../layers/dms-ui/app/entries/mockups/manage";
import type { MockupPageState } from "../layers/dms-ui/app/entries/utils/mockup";
import { mockupPage, VIEWER_LOCALE } from "./helpers/mockup-runtime";
import { stubObjectUrls } from "./helpers/object-urls";

const urls = stubObjectUrls();
const image = (name: string) => new Blob([name], { type: "image/webp" });
const keyOf = (
  page: MockupPageState,
  realData: boolean,
  locale = VIEWER_LOCALE,
) => captureKey(page, realData, locale);

afterEach(() => {
  document.documentElement.classList.remove("dark");
  clearMockupCaptures("demo");
  clearMockupCaptures("other");
});

describe("the key of a page's capture", () => {
  const page = mockupPage({ id: "orders" });

  it("is the same for the same page and another for a page that draws another way (fails when an edit of the page, its theme or Real data keeps the old image current)", () => {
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
  });

  it("follows the dashboard's color mode for a page that names no theme, in a computed that read it, so a capture of the other theme is never current (fails when the scheme is read once and the key stays the light one after the switch to dark)", async () => {
    const unthemed = { ...page, options: { locale: "fr" } };
    const key = computed(() => keyOf(unthemed, false));
    const light = key.value;

    document.documentElement.classList.add("dark");
    await nextTick();
    await new Promise((resolve) => setTimeout(resolve, 0));
    const dark = key.value;
    document.documentElement.classList.remove("dark");
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(dark).not.toBe(light);
    expect(key.value).toBe(light);
  });

  it("keys a page that names no theme by the scheme it is asked for, whatever the dashboard shows, so the other scheme's key is known before the dashboard switches (fails when the key of the other scheme is the dashboard's own, or a page pinned to a theme still changes with the scheme)", () => {
    const unthemed = { ...page, options: { locale: "fr" } };
    const pinned = { ...page, options: { theme: "light" as const } };

    expect(captureKey(unthemed, false, "en", "dark")).not.toBe(
      captureKey(unthemed, false, "en", "light"),
    );
    expect(captureKey(unthemed, false, "en", "light")).toBe(
      keyOf(unthemed, false),
    );
    expect(captureKey(pinned, false, "en", "dark")).toBe(
      captureKey(pinned, false, "en", "light"),
    );
  });

  it("keeps the page's own theme whatever the dashboard shows (fails when a page pinned to light is keyed by the dashboard's dark)", async () => {
    const pinned = { ...page, options: { theme: "light" as const } };
    const key = computed(() => keyOf(pinned, false));
    const light = key.value;

    document.documentElement.classList.add("dark");
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(key.value).toBe(light);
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

  it("reads each page's key, image, height and blocks in each scheme as the server sent them (fails when a field is dropped or read from another one, which draws a page at the wrong height or without its pins, or when the dark capture is read as the light one)", () => {
    const seeded = parseSeededCaptures({
      home: {
        light: { key: "k1", src: SRC, height: 900, blocks: [BLOCK] },
        dark: { key: "k1d", src: SRC },
      },
      orders: { light: { key: "k2", src: SRC } },
    });

    expect(shownCapture(seeded, "home", "light")).toEqual({
      page: "home",
      scheme: "light",
      key: "k1",
      url: SRC,
      height: 900,
      blocks: [BLOCK],
    });
    expect(shownCapture(seeded, "home", "dark")).toEqual({
      page: "home",
      scheme: "dark",
      key: "k1d",
      url: SRC,
    });
    expect(seeded.size).toBe(3);
  });

  it("leaves out a page whose key, image or blocks are not what the server sends, so it is drawn live (fails when a guard checks the top level alone)", () => {
    const seeded = parseSeededCaptures({
      noKey: { light: { src: SRC } },
      numericKey: { light: { key: 4, src: SRC } },
      remote: { light: { key: "k", src: "https://example.test/a.webp" } },
      script: { light: { key: "k", src: "javascript:alert(1)" } },
      svg: { light: { key: "k", src: "data:image/svg+xml;base64,AAAA" } },
      badBlock: {
        light: { key: "k", src: SRC, blocks: [{ path: "b", rect: { x: 0 } }] },
      },
      notAList: { light: { key: "k", src: SRC, blocks: "none" } },
      sepia: { sepia: { key: "k", src: SRC } },
      flat: { key: "k", src: SRC },
      good: { light: { key: "k", src: SRC } },
    });

    expect([...seeded.values()].map(({ page }) => page)).toEqual(["good"]);
    expect(parseSeededCaptures("nothing").size).toBe(0);
    expect(parseSeededCaptures([]).size).toBe(0);
  });

  it("keeps a capture this browser took, which a read that comes later never replaces, and takes the server's for the other pages (fails when the seed overwrites the store)", () => {
    storePageCapture("demo", {
      page: "home",
      scheme: "light",
      key: "mine",
      image: image("mine"),
    });

    seedPageCaptures(
      "demo",
      parseSeededCaptures({
        home: {
          light: { key: "theirs", src: SRC },
          dark: { key: "theirs-dark", src: SRC },
        },
        orders: { light: { key: "k2", src: SRC } },
      }),
    );

    expect(pageCapture("demo", "home", "light")?.key).toBe("mine");
    expect(pageCapture("demo", "home", "dark")?.key).toBe("theirs-dark");
    expect(pageCapture("demo", "orders", "light")).toEqual({
      page: "orders",
      scheme: "light",
      key: "k2",
      url: SRC,
    });
    expect(hasSeededCaptures("demo")).toBe(true);
    expect(isCapturePersisted("demo", "orders", "k2")).toBe(true);
    expect(isCapturePersisted("demo", "home", "mine")).toBe(false);
  });

  it("forgets what it held of a mockup when its captures are cleared, so the next viewer reads the server's again (fails when clearing keeps the seeded flag or the record of what the server holds)", () => {
    seedPageCaptures(
      "demo",
      parseSeededCaptures({ home: { light: { key: "k", src: SRC } } }),
    );

    clearMockupCaptures("demo");

    expect(hasSeededCaptures("demo")).toBe(false);
    expect(isCapturePersisted("demo", "home", "k")).toBe(false);
  });
});

describe("the captures of a mockup", () => {
  it("keeps the capture of a page by mockup and page id, a mockup's pages apart from another's (fails when two mockups share a page id's image)", () => {
    storePageCapture("demo", {
      page: "p1",
      scheme: "light",
      key: "k1",
      image: image("demo"),
    });
    storePageCapture("other", {
      page: "p1",
      scheme: "light",
      key: "k9",
      image: image("other"),
    });

    expect(pageCapture("demo", "p1", "light")).toEqual({
      page: "p1",
      scheme: "light",
      key: "k1",
      url: "blob:test-1",
    });
    expect(pageCapture("other", "p1", "light")).toEqual({
      page: "p1",
      scheme: "light",
      key: "k9",
      url: "blob:test-2",
    });
    expect(pageCapture("demo", "p2", "light")).toBeUndefined();
  });

  it("releases the image a new capture replaces, and replaces the whole map so a reader sees the change (fails when the old URLs pile up or the map is edited in place)", () => {
    const store = mockupCaptures("demo");
    storePageCapture("demo", {
      page: "p1",
      scheme: "light",
      key: "k1",
      image: image("first"),
    });
    const before = store.value;

    storePageCapture("demo", {
      page: "p1",
      scheme: "light",
      key: "k2",
      image: image("second"),
    });

    expect(store.value).not.toBe(before);
    expect(before.get("light:p1")?.key).toBe("k1");
    expect(store.value.get("light:p1")).toEqual({
      page: "p1",
      scheme: "light",
      key: "k2",
      url: "blob:test-2",
    });
    expect(urls.revoked).toEqual(["blob:test-1"]);
  });

  it("releases every image of a mockup when it is cleared, and no other mockup's (fails when clearing leaks the URLs or reaches another mockup)", () => {
    storePageCapture("demo", {
      page: "p1",
      scheme: "light",
      key: "k",
      image: image("a"),
    });
    storePageCapture("demo", {
      page: "p2",
      scheme: "light",
      key: "k",
      image: image("b"),
    });
    storePageCapture("other", {
      page: "p1",
      scheme: "light",
      key: "k",
      image: image("c"),
    });

    clearMockupCaptures("demo");

    expect(urls.revoked.sort()).toEqual(["blob:test-1", "blob:test-2"]);
    expect(pageCapture("demo", "p1", "light")).toBeUndefined();
    expect(pageCapture("other", "p1", "light")?.url).toBe("blob:test-3");
  });
});

describe("the capture a frame shows", () => {
  const capture = (scheme: "light" | "dark", key: string): PageCapture => ({
    page: "p1",
    scheme,
    key,
    url: `blob:${scheme}`,
  });
  const held = new Map([
    ["light:p1", capture("light", "kl")],
    ["dark:p1", capture("dark", "kd")],
  ]);

  it("keeps a capture per scheme of a page, so a capture in one scheme replaces nothing of the other (fails when the dark capture overwrites the light one)", () => {
    storePageCapture("demo", {
      page: "p1",
      scheme: "light",
      key: "kl",
      image: image("light"),
    });
    storePageCapture("demo", {
      page: "p1",
      scheme: "dark",
      key: "kd",
      image: image("dark"),
    });

    expect(pageCapture("demo", "p1", "light")?.key).toBe("kl");
    expect(pageCapture("demo", "p1", "dark")?.key).toBe("kd");
    expect(urls.revoked).toEqual([]);
  });

  it("finds the capture a key names in either scheme, and none for a key nothing was drawn from (fails when the lookup reads one scheme alone, so a switch re-captures what it holds)", () => {
    expect(findCapture(held, "p1", "kl")?.url).toBe("blob:light");
    expect(findCapture(held, "p1", "kd")?.url).toBe("blob:dark");
    expect(findCapture(held, "p1", "other")).toBeUndefined();
    expect(findCapture(held, "p2", "kl")).toBeUndefined();
  });

  it("shows the current key's capture, else the scheme's own, else the other's, out of date, so a frame is never blank while the other scheme has an image (fails when a switch to a scheme with no capture blanks the frame, or the current key loses to an old image)", () => {
    expect(shownCapture(held, "p1", "dark", "kl")?.url).toBe("blob:light");
    expect(shownCapture(held, "p1", "dark", "stale")?.url).toBe("blob:dark");
    expect(
      shownCapture(
        new Map([["light:p1", capture("light", "kl")]]),
        "p1",
        "dark",
      )?.url,
    ).toBe("blob:light");
    expect(shownCapture(new Map(), "p1", "dark")).toBeUndefined();
  });
});

describe("the captures of a mockup that is deleted or renamed", () => {
  it("are released with the mockup, and a rename of the title alone keeps them (fails when the images of a mockup that is gone stay in memory, or a title change drops them)", async () => {
    storePageCapture("demo", {
      page: "p1",
      scheme: "light",
      key: "k",
      image: image("a"),
    });
    storePageCapture("other", {
      page: "p1",
      scheme: "light",
      key: "k",
      image: image("b"),
    });

    await renameMockup(async () => ({ name: "demo" }), "demo", {
      title: "Demo",
    });
    expect(pageCapture("demo", "p1", "light")?.url).toBe("blob:test-1");

    await renameMockup(async () => ({ name: "demo-2" }), "demo", {
      name: "demo-2",
    });
    expect(pageCapture("demo", "p1", "light")).toBeUndefined();

    await deleteMockup(async () => ({}), "other");
    expect(pageCapture("other", "p1", "light")).toBeUndefined();
    expect(urls.revoked.sort()).toEqual(["blob:test-1", "blob:test-2"]);
  });
});

describe("the captures of the mockups a list still names", () => {
  it("releases the captures and the upload claim of every mockup the list leaves out, and keeps those it names (fails when a vanished mockup keeps its URLs, or a listed one loses them)", () => {
    storePageCapture("demo", {
      page: "p1",
      scheme: "light",
      key: "k",
      image: image("a"),
    });
    storePageCapture("demo", {
      page: "p2",
      scheme: "light",
      key: "k",
      image: image("b"),
    });
    storePageCapture("other", {
      page: "p1",
      scheme: "light",
      key: "k",
      image: image("c"),
    });
    claimCaptureUpload("demo", "p1", "k");

    keepMockupCaptures(["other"]);

    expect(urls.revoked.sort()).toEqual(["blob:test-1", "blob:test-2"]);
    expect(pageCapture("demo", "p1", "light")).toBeUndefined();
    expect(pageCapture("demo", "p2", "light")).toBeUndefined();
    expect(pageCapture("other", "p1", "light")?.url).toBe("blob:test-3");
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

    storePageCapture("demo", {
      page: "p1",
      scheme: "light",
      key: "k",
      image: image("a"),
    });
    expect(holdsMockupCaptures()).toBe(true);

    clearMockupCaptures("demo");
    expect(holdsMockupCaptures()).toBe(false);
  });
});
