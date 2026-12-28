// @vitest-environment jsdom
import { createApp, h, ref } from "vue";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  BUILT_STATUS_LOOK,
  builtStatus,
  pageBuildOf,
  type MockupBuiltRelation,
  type MockupBuiltStatus,
} from "../layers/dms-ui/app/entries/utils/mockupBuilt";
import { setRegionalPreferencesSource } from "../layers/dms-core/app/utils/regional";
import MockupBuiltSyncStatus from "../layers/dms-ui/app/entries/components/block-preview/MockupBuiltSyncStatus";
import { MOCKUP_UI_STUBS } from "./helpers/mockup-ui-stubs";
import {
  flush,
  mockupPage,
  mockupState,
  mountViewer,
  stubMockupRuntime,
  type MountedViewer,
} from "./helpers/mockup-runtime";

/** A page in sync with its built page, changed field by field. */
function relation(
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

const UNREADABLE = {
  reason: "builder_off",
  message: "off",
} as const satisfies MockupBuiltRelation["unreadable"];

describe("builtStatus", () => {
  it.each<[string, Partial<MockupBuiltRelation>, MockupBuiltStatus]>([
    ["a page that moved from nothing", {}, "matches"],
    ["a built page that moved on", { builtChanged: true }, "built_changed"],
    [
      "a mockup that edited the page",
      { editedLocally: true },
      "edited_locally",
    ],
    [
      "both sides changed",
      { builtChanged: true, editedLocally: true },
      "both_changed",
    ],
    [
      "an unreadable page that also changed (fails when a page that cannot be read shows as changed, and offers a sync that cannot run)",
      { builtChanged: true, editedLocally: true, unreadable: UNREADABLE },
      "unreachable",
    ],
  ])("reads %s as %s", (_, overrides, expected) => {
    expect(builtStatus(relation(overrides))).toBe(expected);
  });

  it("reads a page with no built page as to create (fails when it reads as matching, and the build that creates it goes unsaid)", () => {
    expect(pageBuildOf(undefined).status).toBe("to_create");
  });

  it("gives each status an icon of its own (fails when two statuses differ by their colour alone)", () => {
    const icons = Object.values(BUILT_STATUS_LOOK).map(({ icon }) => icon);

    expect(new Set(icons).size).toBe(6);
  });
});

describe("the sync status button", () => {
  let host: HTMLElement;
  let syncs: number;

  function mount(
    overrides: Partial<MockupBuiltRelation> | undefined,
    props: { isSyncing?: boolean; isBusy?: boolean } = {},
  ): HTMLElement {
    vi.stubGlobal("useI18n", () => ({
      t: (key: string, params?: Record<string, string>) =>
        [key, ...Object.values(params ?? {})].join(" "),
      locale: ref("en-GB"),
    }));
    host = document.createElement("div");
    const app = createApp({
      render: () =>
        h(MockupBuiltSyncStatus, {
          build: pageBuildOf(overrides && relation(overrides)),
          isSyncing: props.isSyncing ?? false,
          isBusy: props.isBusy ?? false,
          onSync: () => (syncs += 1),
        }),
    });
    for (const [name, component] of Object.entries(MOCKUP_UI_STUBS)) {
      app.component(name, component);
    }
    app.mount(host);
    return defined(
      host.querySelector<HTMLElement>("[data-dms-mockup-sync-build]"),
    );
  }

  beforeEach(() => {
    syncs = 0;
  });
  afterEach(() => vi.unstubAllGlobals());

  it("says Syncing and waits while its page syncs (fails when a click during the sync runs it twice)", () => {
    const button = mount({ builtChanged: true }, { isSyncing: true });

    expect(button.textContent?.trim()).toBe("dms.mockup.built_status_syncing");
    expect(button.hasAttribute("disabled")).toBe(true);
  });

  it("waits while another page syncs, keeping its own label (fails when two pages sync at once)", () => {
    const button = mount({ builtChanged: true }, { isBusy: true });

    expect(button.hasAttribute("disabled")).toBe(true);
    expect(button.getAttribute("aria-label")).toBe(
      "dms.mockup.built_status_sync dms.mockup.built_status_built_changed",
    );
  });

  it("is disabled on an unreachable build, gives the reason, and runs nothing (fails when the status offers a sync of a page that cannot be read)", () => {
    const button = mount({ unreadable: UNREADABLE });

    expect(button.hasAttribute("disabled")).toBe(true);
    expect(button.textContent?.trim()).toBe(
      "dms.mockup.built_status_unreachable",
    );
    expect(button.closest("[data-tooltip]")?.getAttribute("data-tooltip")).toBe(
      "dms.mockup.resync_blocked_builder_off dms.mockup.built_hint_unreachable",
    );
    button.click();
    expect(syncs).toBe(0);
  });

  it("names a page with no built page as to create, runs nothing, and takes the focus so its tooltip opens with the keyboard (fails when it offers a sync with no built page to read, or a disabled button hides the hint from the keyboard)", () => {
    const button = mount(undefined);

    expect(button.textContent?.trim()).toBe(
      "dms.mockup.built_status_to_create",
    );
    expect(button.hasAttribute("disabled")).toBe(true);
    expect(button.closest("[tabindex='0']")).not.toBeNull();
    expect(button.closest("[data-tooltip]")?.getAttribute("data-tooltip")).toBe(
      "dms.mockup.built_hint_to_create",
    );
  });

  it("shows a matching page's built version shortened to eight characters, and still syncs on a click (fails when the hash is shown whole, or a page in sync cannot be synced)", () => {
    const button = mount({ current: "0123456789abcdef" });

    expect(button.closest("[data-tooltip]")?.getAttribute("data-tooltip")).toBe(
      "dms.mockup.built_status_matches_hint 01234567",
    );
    button.click();
    expect(syncs).toBe(1);
  });

  it("adds the date the built version was recorded, localised with its time (fails when the tooltip shows the version alone, or the date raw)", () => {
    const recordedAt = "2026-11-13T10:30:00.000Z";
    const button = mount({ current: "0123456789abcdef", recordedAt });
    const date = new Intl.DateTimeFormat("en-GB", {
      dateStyle: "medium",
      timeStyle: "short",
    }).format(new Date(recordedAt));

    expect(button.closest("[data-tooltip]")?.getAttribute("data-tooltip")).toBe(
      `dms.mockup.built_status_matches_hint_dated 01234567 ${date}`,
    );
  });

  it("writes that date in the time zone and the clock of the user's profile (fails when it keeps the browser's)", () => {
    setRegionalPreferencesSource(() => ({
      timeZone: "Asia/Tokyo",
      timeFormat: "h12",
    }));
    const button = mount({
      current: "0123456789abcdef",
      recordedAt: "2026-11-13T10:30:00.000Z",
    });
    setRegionalPreferencesSource(() => ({}));

    expect(
      button.closest("[data-tooltip]")?.getAttribute("data-tooltip"),
    ).toMatch(/0?7:30\s?pm$/i);
  });
});

function defined<T>(value: T | null | undefined): T {
  if (value === null || value === undefined) throw new Error("missing");
  return value;
}

describe("the status of each page in the viewer", () => {
  let viewer: MountedViewer | undefined;
  const find = (selector: string) =>
    viewer?.host.querySelector<HTMLElement>(selector) ?? null;
  const marker = (page: string) =>
    find(`[data-dms-mockup-page-row="${page}"] [data-dms-mockup-page-built]`)
      ?.dataset.dmsMockupPageBuilt;

  beforeEach(async () => {
    stubMockupRuntime({
      spec: {
        version: 1,
        pages: [
          { id: "orders", title: "Orders", tree: [] },
          { id: "order", title: "Order", parent: "orders", tree: [] },
          { id: "customers", title: "Customers", tree: [] },
          { id: "stock", title: "Stock", tree: [] },
          { id: "seats", title: "Seats", extends: "saas.team", tree: [] },
          { id: "plans", title: "Plans", extends: "saas.team", tree: [] },
          { id: "poster", title: "Poster", custom: true, tree: [] },
        ],
      },
    });
    viewer = await mountViewer();
    await viewer.publish(
      "state",
      mockupState({
        pages: [
          mockupPage({ id: "orders", title: "Orders", built: relation() }),
          mockupPage({
            id: "order",
            title: "Order",
            built: relation({ builtChanged: true, editedLocally: true }),
          }),
          mockupPage({ id: "customers", title: "Customers" }),
          mockupPage({
            id: "stock",
            title: "Stock",
            built: relation({ editedLocally: true }),
          }),
          mockupPage({
            id: "seats",
            title: "Team",
            place: { kind: "extension", target: "saas.team", menu: "app" },
            built: relation({ kind: "extension", builtChanged: true }),
          }),
          mockupPage({ id: "poster", title: "Poster", custom: true }),
        ],
      }),
    );
    await viewer.say({ type: "ready" });
  });

  afterEach(() => {
    viewer?.unmount();
    viewer = undefined;
    vi.unstubAllGlobals();
  });

  it("marks each page of the Pages tab, a sub-page too, by its status, and a page with no built page as to create (fails when a sub-page is left unmarked, or a page to create goes unsaid)", async () => {
    find('[data-dms-mockup-panel-tab="pages"]')?.click();
    await flush();

    expect(marker("orders")).toBe("matches");
    expect(marker("order")).toBe("both_changed");
    expect(marker("stock")).toBe("edited_locally");
    expect(marker("customers")).toBe("to_create");
    expect(
      find(
        '[data-dms-mockup-page-row="stock"] [data-dms-mockup-page-built]',
      )?.getAttribute("aria-label"),
    ).toContain("dms.mockup.built_status_edited_locally");
  });

  it("gives every page that extends one page the status they are drawn with, and none to a page left as one sketch (fails when the second extension reads as a page to create, or the tab promises a build that refuses the sketch)", async () => {
    find('[data-dms-mockup-panel-tab="pages"]')?.click();
    await flush();

    expect(marker("seats")).toBe("built_changed");
    expect(marker("plans")).toBe("built_changed");
    expect(marker("poster")).toBeUndefined();
  });

  it("still opens a page on a click on its row, marker included (fails when the marker swallows the click)", async () => {
    find('[data-dms-mockup-panel-tab="pages"]')?.click();
    await flush();

    find('[data-dms-mockup-page-row="stock"] [data-dms-mockup-page-built]')
      ?.closest("button")
      ?.click();
    await flush();

    expect(
      find('[data-dms-mockup-page-row="stock"] [aria-current="page"]'),
    ).not.toBeNull();
  });

  it("leaves the canvas without the old pill, and shows the open page's status in the top bar, a page to create included (fails when the pill stays over the canvas, or Customers shows the status of the page before)", async () => {
    expect(find("[data-dms-mockup-built-pill]")).toBeNull();

    expect(
      find("[data-dms-mockup-topbar] [data-dms-mockup-sync-build]")?.dataset
        .dmsMockupBuiltStatus,
    ).toBe("matches");

    find('[data-dms-mockup-panel-tab="pages"]')?.click();
    await flush();
    find('[data-dms-mockup-page-row="stock"] button')?.click();
    await flush();
    expect(
      find("[data-dms-mockup-topbar] [data-dms-mockup-sync-build]")?.dataset
        .dmsMockupBuiltStatus,
    ).toBe("edited_locally");

    find('[data-dms-mockup-page-row="customers"] button')?.click();
    await flush();
    expect(
      find("[data-dms-mockup-sync-build]")?.dataset.dmsMockupBuiltStatus,
    ).toBe("to_create");
  });
});
