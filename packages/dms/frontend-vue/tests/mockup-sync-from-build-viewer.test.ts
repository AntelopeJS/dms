// @vitest-environment jsdom
import { createApp } from "vue";
import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import type { MockupBuiltRelation } from "../layers/dms-ui/app/entries/utils/mockupBuilt";
import {
  flush,
  mockupPage,
  mockupState,
  type MockupRuntime,
  type MountedViewer,
} from "./helpers/mockup-runtime";
import { mountOverviewViewer } from "./helpers/mockup-overview";

const SYNC_ROUTE = "/api/mockup/sync-from-build";
const SYNC = "[data-dms-mockup-sync-build]";
const OVERVIEW_SYNC = (id: string) =>
  `[data-dms-mockup-overview-frame="${id}"] [data-dms-mockup-overview-sync]`;
const OVERVIEW_DIFFERS = (id: string) =>
  `[data-dms-mockup-overview-frame="${id}"] [data-dms-mockup-built-differs]`;
const sentSchema = z.object({
  mockup: z.string(),
  page: z.string(),
  viewer: z.string().uuid(),
});

/** How a page stands against the built page it copies, in sync by default. */
function copyOf(
  overrides: Partial<MockupBuiltRelation> = {},
): MockupBuiltRelation {
  return {
    kind: "copy",
    ref: "/",
    recorded: "v1",
    current: "v1",
    builtChanged: false,
    editedLocally: false,
    localBlocks: [],
    ...overrides,
  };
}

/** Antony's Home: copied from the built page, extended in the mockup, its built file unchanged. */
const EXTENDED_HOME = copyOf({
  editedLocally: true,
  localBlocks: [{ pointer: "/pages/0/tree/1", type: "KpiCard", id: "promo" }],
});

const pages = () => [
  mockupPage({ id: "home", title: "Home", built: EXTENDED_HOME }),
  mockupPage({ id: "stock", title: "Stock", built: copyOf({ ref: "/stock" }) }),
  mockupPage({ id: "notes", title: "Notes" }),
  mockupPage({
    id: "orders-plus",
    title: "Orders plus",
    place: { kind: "extension", target: "shop.orders", menu: "app" },
    built: {
      kind: "extension",
      ref: "/shop/orders",
      recorded: "v1",
      current: "v2",
      builtChanged: true,
      editedLocally: true,
      localBlocks: [{ pointer: "/pages/3/tree/0", type: "KpiCard" }],
    },
  }),
  mockupPage({
    id: "moved",
    title: "Moved",
    built: copyOf({ ref: "/moved", current: "v2", builtChanged: true }),
  }),
  mockupPage({
    id: "gone",
    title: "Gone",
    built: copyOf({
      ref: "/gone",
      unreadable: {
        reason: "builder_off",
        message: "the builder is off, so the built page cannot be read",
      },
    }),
  }),
];

let viewer: MountedViewer | undefined;
let runtime: MockupRuntime;
/** The requests to the sync route, and the answer each one waits for. */
let posts: {
  body: unknown;
  answer: (value: { url: string } | Error) => void;
}[];

async function mount(query: Record<string, string>): Promise<MountedViewer> {
  ({ viewer, runtime } = await mountOverviewViewer(6, [], query, pages()));
  posts = [];
  runtime.intercept((url, init) => {
    if (url !== SYNC_ROUTE) return undefined;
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

const find = (selector: string) =>
  viewer?.host.querySelector<HTMLElement>(selector) ?? null;
const button = () => find(SYNC);
/** The reason Sync from build gives in its tooltip on the button `selector` finds. */
const reasonOf = (selector: string) =>
  find(selector)?.closest("[data-tooltip]")?.getAttribute("data-tooltip");

async function clickWhenShown(selector: string): Promise<void> {
  await vi.waitFor(() => expect(find(selector)).not.toBeNull());
  find(selector)?.click();
  await flush();
}

async function click(selector = SYNC): Promise<void> {
  find(selector)?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
  await flush();
}

/** The text the confirmation dialog draws in its body. */
function confirmBodyText(index = 0): string {
  const body = runtime.confirms.asked[index]?.body;
  const host = document.createElement("div");
  const app = createApp({ render: () => body?.() });
  app.mount(host);
  const text = host.textContent ?? "";
  app.unmount();
  return text;
}

afterEach(() => {
  viewer?.unmount();
  viewer = undefined;
  vi.unstubAllGlobals();
});

describe("Sync from build in the top bar", () => {
  it("offers the action on Home copied from the built page and extended in the mockup while its built file is unchanged, saying the mockup changed it (fails when the action waits for the built page to change)", async () => {
    await mount({ name: "demo", page: "home" });

    expect(button()?.getAttribute("aria-label")).toBe(
      "dms.mockup.built_status_sync dms.mockup.built_status_edited_locally",
    );
    expect(button()?.hasAttribute("disabled")).toBe(false);
    expect(button()?.getAttribute("data-dms-mockup-built-status")).toBe(
      "edited_locally",
    );
    expect(reasonOf(SYNC)).toBe("dms.mockup.built_cause_edited");
  });

  it("offers it on every page related to a built page, with the status and the cause of each, and on no other page (fails when a page in sync loses the action, or one that differs shows no cause)", async () => {
    const shown = async (page: string) => {
      viewer?.unmount();
      await mount({ name: "demo", page });
      return {
        status: button()?.getAttribute("data-dms-mockup-built-status"),
        hint: button() ? reasonOf(SYNC) : undefined,
      };
    };

    expect(await shown("stock")).toEqual({
      status: "matches",
      hint: "dms.mockup.built_status_matches_hint v1",
    });
    expect(await shown("moved")).toEqual({
      status: "built_changed",
      hint: "dms.mockup.built_cause_built",
    });
    expect(await shown("orders-plus")).toEqual({
      status: "both_changed",
      hint: "dms.mockup.built_cause_both",
    });
    expect(await shown("notes")).toEqual({
      status: undefined,
      hint: undefined,
    });
  });

  it("shows the action disabled, the reason in its tooltip, while the built page cannot be read (fails when the action disappears instead)", async () => {
    await mount({ name: "demo", page: "gone" });

    expect(button()?.hasAttribute("disabled")).toBe(true);
    expect(reasonOf(SYNC)).toBe("dms.mockup.resync_blocked_builder_off");
    await click();
    expect(runtime.confirms.asked).toEqual([]);
  });
});

describe("Sync from build in the top bar, run", () => {
  it("is gone while a past version shows, which a sync would not rewrite (fails when it stays over a version, where a click would overwrite the current spec instead of the version on screen)", async () => {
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
      expect(find("[data-dms-mockup-version-banner]")).not.toBeNull(),
    );
    expect(button()).toBeNull();
  });

  it("asks to confirm, listing the blocks of the mockup the sync loses, and posts nothing when the developer cancels (fails on overwriting the page without a confirmation, or one that hides what is lost)", async () => {
    await mount({ name: "demo", page: "home" });
    runtime.confirms.answer = false;

    await click();

    expect(runtime.confirms.asked).toHaveLength(1);
    expect(runtime.confirms.asked[0]?.title).toContain(
      "dms.mockup.resync_confirm_title",
    );
    expect(confirmBodyText()).toContain("dms.mockup.resync_lost_blocks");
    expect(confirmBodyText()).toContain("KpiCard · promo");
    expect(posts).toEqual([]);
  });

  it("once confirmed, posts the mockup, the page and the session's viewer to the one sync route, and a second click while it runs posts nothing more (fails on picking a route by the page's fields, syncing without the viewer, or running twice at once)", async () => {
    await mount({ name: "demo", page: "home" });

    await click();
    await vi.waitFor(() => expect(posts).toHaveLength(1));
    expect(sentSchema.parse(posts[0]?.body)).toMatchObject({
      mockup: "demo",
      page: "home",
    });
    expect(button()?.hasAttribute("disabled")).toBe(true);

    await click();
    expect(posts).toHaveLength(1);

    posts[0]?.answer({ url: "/mockup?name=demo&page=home" });
    await vi.waitFor(() =>
      expect(button()?.hasAttribute("disabled")).toBe(false),
    );
    expect(runtime.pushes).toEqual([]);
  });

  it("syncs an extension through the same route and dialog (fails when an extension is synced another way)", async () => {
    await mount({ name: "demo", page: "orders-plus" });

    await click();

    expect(confirmBodyText()).toContain("KpiCard");
    await vi.waitFor(() => expect(posts).toHaveLength(1));
    expect(sentSchema.parse(posts[0]?.body).page).toBe("orders-plus");
  });

  it("keeps the refusal of a held block in the dialog and lets the next click run (fails when a 409 is swallowed, or the button stays disabled after a failure)", async () => {
    await mount({ name: "demo", page: "home" });

    await click();
    await vi.waitFor(() => expect(posts).toHaveLength(1));
    posts[0]?.answer(Object.assign(new Error("held"), { status: 409 }));
    await vi.waitFor(() => expect(runtime.confirms.failures).toHaveLength(1));

    expect(runtime.confirms.failures[0]?.message).toBe(
      "dms.mockup.resync_failed",
    );
    await vi.waitFor(() =>
      expect(button()?.hasAttribute("disabled")).toBe(false),
    );
    await click();
    await vi.waitFor(() => expect(posts).toHaveLength(2));
  });
});

describe("Sync from build in the Overview", () => {
  it("leaves the top bar without the status button, which belongs to an open page (fails when the bar shows the button of the page last opened over the diagram)", async () => {
    await mount({ name: "demo" });

    expect(button()).toBeNull();
  });

  it("shows under Open on Home copied and extended in the mockup, with the warning on its title, and on no page related to no built page (fails when the Overview offers it only once the built page changed)", async () => {
    await mount({ name: "demo" });

    await click('[data-dms-mockup-overview-frame="home"]');
    expect(find(OVERVIEW_SYNC("home"))?.textContent?.trim()).toBe(
      "dms.mockup.resync",
    );
    expect(
      find(OVERVIEW_DIFFERS("home"))?.getAttribute(
        "data-dms-mockup-built-differs",
      ),
    ).toBe("built_cause_edited");

    await click('[data-dms-mockup-overview-frame="notes"]');
    expect(
      find(
        '[data-dms-mockup-overview-frame="notes"] [data-dms-mockup-overview-open]',
      ),
    ).not.toBeNull();
    expect(find(OVERVIEW_SYNC("notes"))).toBeNull();
  });

  it("shows it disabled, with the reason, on a page whose built page cannot be read (fails when it disappears)", async () => {
    await mount({ name: "demo" });

    await click('[data-dms-mockup-overview-frame="gone"]');

    expect(find(OVERVIEW_SYNC("gone"))?.hasAttribute("disabled")).toBe(true);
    expect(reasonOf(OVERVIEW_SYNC("gone"))).toBe(
      "dms.mockup.resync_blocked_builder_off",
    );
  });

  it("syncs the picked page once confirmed, and opens nothing (fails on syncing another page, skipping the confirmation, or navigating to the page)", async () => {
    await mount({ name: "demo" });
    await click('[data-dms-mockup-overview-frame="home"]');

    await click(OVERVIEW_SYNC("home"));

    expect(runtime.confirms.asked).toHaveLength(1);
    await vi.waitFor(() => expect(posts).toHaveLength(1));
    expect(sentSchema.parse(posts[0]?.body).page).toBe("home");
    expect(runtime.pushes).toEqual([]);
  });
});
