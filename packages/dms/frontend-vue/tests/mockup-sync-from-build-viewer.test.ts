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
const SYNC = "[data-dms-mockup-sync-build]";
const sentViewerSchema = z.object({ viewer: z.string().uuid() });
const pages = () => [
  mockupPage({ id: "home", title: "Home", livePage: { ref: "home" } }),
  mockupPage({ id: "notes", title: "Notes" }),
];

let viewer: MountedViewer | undefined;
let runtime: MockupRuntime;
/** The requests to the from-page route, and the answer each one waits for. */
let posts: {
  body: unknown;
  answer: (value: FromPageAnswer | Error) => void;
}[];

async function mount(query: Record<string, string>): Promise<MountedViewer> {
  ({ viewer, runtime } = await mountOverviewViewer(2, [], query, pages()));
  posts = [];
  runtime.intercept((url, init) => {
    if (url !== FROM_PAGE) return undefined;
    return new Promise<object>((resolve, reject) => {
      posts.push({
        body: init?.body,
        answer: (value) =>
          value instanceof Error ? reject(value) : resolve(value),
      });
    });
  });
  return viewer;
}

const button = () => viewer?.host.querySelector<HTMLButtonElement>(SYNC);

async function clickWhenShown(selector: string): Promise<void> {
  await vi.waitFor(() =>
    expect(viewer?.host.querySelector(selector)).not.toBeNull(),
  );
  viewer?.host.querySelector<HTMLElement>(selector)?.click();
  await flush();
}

async function click(): Promise<void> {
  button()?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
  await flush();
}

afterEach(() => {
  viewer?.unmount();
  viewer = undefined;
  vi.unstubAllGlobals();
});

describe("Sync from build in the viewer's top bar", () => {
  it("shows on a page linked to a built page, and on no unlinked page, the Overview or the DB explorer (fails when it shows for every page, for the Overview, or never)", async () => {
    await mount({ name: "demo", page: "home" });
    expect(button()?.textContent?.trim()).toBe("dms.mockup.resync");

    viewer?.unmount();
    await mount({ name: "demo", page: "notes" });
    expect(button()).toBeNull();

    viewer?.unmount();
    await mount({ name: "demo" });
    expect(button()).toBeNull();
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
    expect(button()).not.toBeNull();

    await clickWhenShown("[data-dms-mockup-history]");
    await clickWhenShown('[data-dms-mockup-version-preview="1"]');

    await vi.waitFor(() =>
      expect(
        viewer?.host.querySelector("[data-dms-mockup-version-banner]"),
      ).not.toBeNull(),
    );
    expect(button()).toBeNull();
  });

  it("posts the page's reference, the mockup and the first answer's digest with replace, and a second click while it runs posts nothing more (fails on posting the path, replacing without the digest or without the session's viewer, or running twice at once)", async () => {
    await mount({ name: "demo", page: "home" });

    await click();
    expect(posts.map((post) => post.body)).toEqual([
      { pageRef: "home", mockup: "demo" },
    ]);
    posts[0]?.answer({ url: "/mockup?name=demo", stale: false, digest: "d1" });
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
    expect(posts).toHaveLength(3);
  });
});
