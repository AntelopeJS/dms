// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import {
  captureKey,
  clearMockupCaptures,
  hasSeededCaptures,
  isCapturePersisted,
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
import { mockupPage } from "./helpers/mockup-runtime";
import { stubObjectUrls } from "./helpers/object-urls";

const urls = stubObjectUrls();
const image = (name: string) => new Blob([name], { type: "image/webp" });

afterEach(() => {
  clearMockupCaptures("demo");
  clearMockupCaptures("other");
});

describe("the key of a page's capture", () => {
  const page = mockupPage({ id: "orders" });

  it("is the same for the same page and another for a page that draws another way (fails when an edit of the page, its theme or Real data keeps the old image current)", () => {
    const key = captureKey(page, false);

    expect(captureKey({ ...page }, false)).toBe(key);
    expect(
      captureKey(
        { ...page, tree: [{ type: "KpiCard", options: { title: "Edited" } }] },
        false,
      ),
    ).not.toBe(key);
    expect(
      captureKey(
        { ...page, options: { ...page.options, theme: "light" } },
        false,
      ),
    ).not.toBe(key);
    expect(captureKey({ ...page, title: "Renamed" }, false)).not.toBe(key);
    expect(captureKey(page, true)).not.toBe(key);
  });

  it("changes with the route of the page's fixture batch, whose digest is the rows it draws and which its tree never holds (fails when editing a fixture's rows keeps the old image current)", () => {
    const rows = {
      ...page,
      fixtures: "/api/mockup/demo/pages/orders/fixtures?v=a1",
    };

    expect(captureKey({ ...rows }, false)).toBe(captureKey(rows, false));
    expect(
      captureKey(
        { ...rows, fixtures: "/api/mockup/demo/pages/orders/fixtures?v=b2" },
        false,
      ),
    ).not.toBe(captureKey(rows, false));
    expect(captureKey(rows, false)).not.toBe(captureKey(page, false));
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

    expect(captureKey(edited, true)).not.toBe(captureKey(live, true));
    expect(captureKey(edited, false)).toBe(captureKey(live, false));
  });

  it("is a short name in the alphabet the server keeps it by, however large the page (fails when the key is the page's whole render)", () => {
    const large = {
      ...page,
      tree: Array.from({ length: 200 }, (_, index) => ({
        type: "KpiCard",
        options: { title: `KPI ${index}` },
      })),
    };

    expect(captureKey(large, false)).toMatch(/^[\w.~-]{1,128}$/);
    expect(captureKey(large, false)).not.toBe(captureKey(page, false));
  });
});

describe("the captures the server held", () => {
  const SRC = "data:image/webp;base64,AAAA";
  const BLOCK = { path: "block-0", rect: { x: 0, y: 0, width: 4, height: 2 } };

  it("reads each page's key, image, height and blocks as the server sent them", () => {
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

  it("forgets what it held of a mockup when its captures are cleared", () => {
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
