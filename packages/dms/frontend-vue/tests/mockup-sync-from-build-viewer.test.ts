// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import {
  flush,
  mockupPage,
  mockupState,
  type MockupRuntime,
  type MountedViewer,
} from "./helpers/mockup-runtime";
import { mountOverviewViewer } from "./helpers/mockup-overview";

interface FromPageAnswer {
  url?: string;
  stale?: boolean;
  digest?: string;
}

const FROM_PAGE = "/api/mockup/from-page";
const SYNC_EXTENSION = "/api/mockup/sync-extension";
const BADGE = "[data-dms-mockup-out-of-sync]";
const SYNC = "[data-dms-mockup-sync-build]";
const OVERVIEW_SYNC = (id: string) =>
  `[data-dms-mockup-overview-frame="${id}"] [data-dms-mockup-overview-sync]`;
const sentViewerSchema = z.object({ viewer: z.string().uuid() });
const pages = (version = "v1") => [
  mockupPage({ id: "home", title: "Home", livePage: { ref: "home", version } }),
  mockupPage({
    id: "stock",
    title: "Stock",
    livePage: { ref: "stock", version: "v1" },
  }),
  mockupPage({ id: "notes", title: "Notes" }),
];

let viewer: MountedViewer | undefined;
let runtime: MockupRuntime;
/** The requests to the from-page route, and the answer each one waits for. */
let posts: {
  body: unknown;
  answer: (value: FromPageAnswer | Error) => void;
}[];

async function mount(
  query: Record<string, string>,
  outOfSync: string[] = ["home"],
  shown = pages(),
): Promise<MountedViewer> {
  ({ viewer, runtime } = await mountOverviewViewer(3, [], query, shown));
  runtime.outOfSync.push(...outOfSync);
  await showTabAgain();
  posts = [];
  runtime.intercept((url, init) => {
    if (url !== FROM_PAGE && url !== SYNC_EXTENSION) return undefined;
    return new Promise<object>((resolve, reject) => {
      posts.push({
        body: init?.body,
        answer: (value) =>
          value instanceof Error ? reject(value) : resolve(value),
      });
    });
  });
  await flush();
  return viewer;
}

/** Hides the tab and shows it again, as the developer does coming back from the built page in another tab. */
async function showTabAgain(): Promise<void> {
  for (const state of ["hidden", "visible"]) {
    Object.defineProperty(document, "visibilityState", {
      value: state,
      configurable: true,
    });
    document.dispatchEvent(new Event("visibilitychange"));
    await flush();
  }
}

const find = (selector: string) =>
  viewer?.host.querySelector<HTMLElement>(selector) ?? null;
const badge = () => find(BADGE);
const button = () => find(SYNC);

async function clickWhenShown(selector: string): Promise<void> {
  await vi.waitFor(() => expect(find(selector)).not.toBeNull());
  find(selector)?.click();
  await flush();
}

async function click(selector = SYNC): Promise<void> {
  find(selector)?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
  await flush();
}

afterEach(() => {
  viewer?.unmount();
  viewer = undefined;
  vi.unstubAllGlobals();
});

describe("the out-of-sync badge over the canvas", () => {
  it("shows over an open page the backend lists out of sync, and on no other linked page, on the Overview or in the top bar (fails when it shows for every linked page, on the Overview, or Sync from build stays in the top bar)", async () => {
    await mount({ name: "demo", page: "home" });
    expect(badge()?.textContent).toContain("dms.mockup.out_of_sync_badge");
    expect(button()?.textContent?.trim()).toBe("dms.mockup.resync_action");
    expect(find("[data-dms-mockup-topbar] " + SYNC)).toBeNull();

    viewer?.unmount();
    await mount({ name: "demo", page: "stock" });
    expect(badge()).toBeNull();

    viewer?.unmount();
    await mount({ name: "demo", page: "home" }, []);
    expect(badge()).toBeNull();

    viewer?.unmount();
    await mount({ name: "demo" });
    expect(badge()).toBeNull();
  });

  it("reads again which pages are out of sync once a page's link moves (fails when the badge stays after a sync recorded the built page's new version)", async () => {
    await mount({ name: "demo", page: "home" });
    expect(badge()).not.toBeNull();

    runtime.outOfSync.length = 0;
    await viewer?.publish("state", mockupState({ pages: pages("v2") }));

    await vi.waitFor(() => expect(badge()).toBeNull());
  });

  it("is gone while a past version shows, which a sync would not rewrite (fails when it stays over a version, where a click would convert into the current spec instead of the version on screen)", async () => {
    await mount({ name: "demo", page: "home" });
    const past = mockupState({ revision: 0, pages: pages() });
    const version = (seq: number, summary: string) => ({
      seq,
      by: "disk",
      comments: 0,
      summary,
      at: new Date().toISOString(),
    });
    runtime.intercept((url) => {
      if (url === "/api/mockup/demo/history") {
        return Promise.resolve({
          versions: [version(2, "Changed"), version(1, "Created")],
        });
      }
      return url.endsWith("/history/1")
        ? Promise.resolve({
            ...version(1, "Created"),
            spec: {},
            state: past,
            annotations: [],
          })
        : undefined;
    });
    expect(badge()).not.toBeNull();

    await clickWhenShown("[data-dms-mockup-history]");
    await clickWhenShown('[data-dms-mockup-version-preview="1"]');

    await vi.waitFor(() =>
      expect(find("[data-dms-mockup-version-banner]")).not.toBeNull(),
    );
    expect(badge()).toBeNull();
  });

  it("asks to confirm and posts nothing when the developer cancels (fails on overwriting the mockup page without a confirmation)", async () => {
    await mount({ name: "demo", page: "home" });
    runtime.confirms.answer = false;

    await click();

    expect(runtime.confirms.asked).toHaveLength(1);
    expect(runtime.confirms.asked[0]?.title).toContain(
      "dms.mockup.resync_confirm_title",
    );
    expect(posts).toEqual([]);
  });

  it("once confirmed, posts the page's reference, the mockup and the first answer's digest with replace, and a second click while it runs posts nothing more (fails on posting the path, replacing without the digest or without the session's viewer, or running twice at once)", async () => {
    await mount({ name: "demo", page: "home" });

    await click();
    await vi.waitFor(() => expect(posts).toHaveLength(1));
    expect(posts[0]?.body).toEqual({ pageRef: "home", mockup: "demo" });
    posts[0]?.answer({ url: "/mockup?name=demo", stale: true, digest: "d1" });
    await vi.waitFor(() => expect(posts).toHaveLength(2));
    const { viewer: sentViewer } = sentViewerSchema.parse(posts[1]?.body);
    expect(posts[1]?.body).toEqual({
      pageRef: "home",
      mockup: "demo",
      replace: true,
      digest: "d1",
      viewer: sentViewer,
    });
    expect(button()?.hasAttribute("disabled")).toBe(true);

    await click();
    expect(posts).toHaveLength(2);

    posts[1]?.answer({ url: "/mockup?name=demo&page=home" });
    await vi.waitFor(() =>
      expect(button()?.hasAttribute("disabled")).toBe(false),
    );
    expect(runtime.pushes).toEqual([]);
    expect(runtime.toasts).toEqual([]);
  });

  it("presents the refusal of a held block as the sync's error and lets the next click run (fails when a 409 is swallowed, or the button stays disabled after a failure)", async () => {
    await mount({ name: "demo", page: "home" });

    await click();
    await vi.waitFor(() => expect(posts).toHaveLength(1));
    posts[0]?.answer({ url: "/mockup?name=demo", stale: true, digest: "d1" });
    await vi.waitFor(() => expect(posts).toHaveLength(2));
    posts[1]?.answer(Object.assign(new Error("held"), { status: 409 }));
    await vi.waitFor(() => expect(runtime.toasts).toHaveLength(1));

    expect(runtime.toasts[0]).toMatchObject({
      color: "error",
      fallbackKey: "dms.mockup.resync_failed",
    });
    await vi.waitFor(() =>
      expect(button()?.hasAttribute("disabled")).toBe(false),
    );
    await click();
    await vi.waitFor(() => expect(posts).toHaveLength(3));
  });
});

describe("Sync from build in the Overview", () => {
  it("shows under Open on a picked page the backend lists out of sync, and on no other picked page (fails when it shows on every linked page, or never)", async () => {
    await mount({ name: "demo" });

    await click('[data-dms-mockup-overview-frame="stock"]');
    expect(
      find(
        '[data-dms-mockup-overview-frame="stock"] [data-dms-mockup-overview-open]',
      ),
    ).not.toBeNull();
    expect(find(OVERVIEW_SYNC("stock"))).toBeNull();

    await click('[data-dms-mockup-overview-frame="home"]');
    expect(find(OVERVIEW_SYNC("home"))?.textContent?.trim()).toBe(
      "dms.mockup.resync",
    );
  });

  it("converts the picked page once confirmed, and opens nothing (fails on syncing another page, skipping the confirmation, or navigating to the page)", async () => {
    await mount({ name: "demo" });
    await click('[data-dms-mockup-overview-frame="home"]');

    await click(OVERVIEW_SYNC("home"));

    expect(runtime.confirms.asked).toHaveLength(1);
    await vi.waitFor(() => expect(posts).toHaveLength(1));
    expect(posts[0]?.body).toEqual({ pageRef: "home", mockup: "demo" });
    expect(runtime.pushes).toEqual([]);
  });
});

describe("Sync from build on an extension of a built page", () => {
  const extension = () => [
    mockupPage({
      id: "orders-plus",
      title: "Orders plus",
      place: { kind: "extension", target: "shop.orders", menu: "app" },
      sourceVersion: "v1",
    }),
    mockupPage({ id: "notes", title: "Notes" }),
    mockupPage({ id: "stock", title: "Stock" }),
  ];

  it("shows over an extension the backend lists out of sync and, once confirmed, syncs it by its page id without converting it (fails when an extension never shows the badge, or a sync posts the from-page route that converts the page over its extension)", async () => {
    await mount(
      { name: "demo", page: "orders-plus" },
      ["orders-plus"],
      extension(),
    );
    expect(badge()).not.toBeNull();

    await click();

    expect(runtime.confirms.asked[0]?.description).toContain(
      "dms.mockup.resync_extension_description",
    );
    await vi.waitFor(() => expect(posts).toHaveLength(1));
    expect(posts[0]?.body).toEqual({ mockup: "demo", page: "orders-plus" });
    posts[0]?.answer({});
    await vi.waitFor(() =>
      expect(button()?.hasAttribute("disabled")).toBe(false),
    );
    expect(posts).toHaveLength(1);
  });

  it("shows no badge on an extension the backend does not list (fails when every extension shows it)", async () => {
    await mount({ name: "demo", page: "orders-plus" }, [], extension());

    expect(badge()).toBeNull();
  });
});
