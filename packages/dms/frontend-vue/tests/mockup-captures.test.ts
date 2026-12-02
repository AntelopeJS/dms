// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import {
  captureKey,
  claimCaptureUpload,
  clearMockupCaptures,
  holdsMockupCaptures,
  keepMockupCaptures,
  mockupCaptures,
  pageCapture,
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

  it("is the same for the same page and another for a page that draws another way (fails when an edit of the page, its theme, the canvas's scheme, Real data or the CSS variables keeps the old image current)", () => {
    const key = captureKey(page, false, {}, "light");

    expect(captureKey({ ...page }, false, {}, "light")).toBe(key);
    expect(
      captureKey(
        { ...page, tree: [{ type: "KpiCard", options: { title: "Edited" } }] },
        false,
        {},
        "light",
      ),
    ).not.toBe(key);
    expect(
      captureKey(
        { ...page, options: { ...page.options, theme: "light" } },
        false,
        {},
        "light",
      ),
    ).not.toBe(key);
    expect(
      captureKey({ ...page, title: "Renamed" }, false, {}, "light"),
    ).not.toBe(key);
    expect(captureKey(page, true, {}, "light")).not.toBe(key);
    expect(
      captureKey(page, false, { light: { "--ui-bg": "#000" } }, "light"),
    ).not.toBe(key);
    const unthemed = {
      ...page,
      options: { ...page.options, theme: undefined },
    };
    expect(captureKey(unthemed, false, {}, "dark")).not.toBe(
      captureKey(unthemed, false, {}, "light"),
    );
  });

  it("reads the live tree of a page on real data, and the fixtures' otherwise (fails when Real data draws the sample tree)", () => {
    const live = {
      ...page,
      realTree: [{ type: "KpiCard", options: { title: "Live" } }],
    };

    expect(captureKey(live, true, {}, "light")).toContain("Live");
    expect(captureKey(live, false, {}, "light")).not.toContain("Live");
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
