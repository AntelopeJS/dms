// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import type { MockupBuiltRelation } from "../layers/dms-ui/app/entries/utils/mockupBuilt";
import { mountOverviewViewer, overviewDriver } from "./helpers/mockup-overview";
import {
  flush,
  mockupPage,
  mockupState,
  type MountedViewer,
} from "./helpers/mockup-runtime";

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

/** One page in each status, then two no build writes: a settings page the mockup drew itself, and a page left as one sketch. */
const pages = () => [
  mockupPage({ id: "customers", title: "Customers" }),
  mockupPage({
    id: "quote",
    title: "Quote",
    built: copyOf({
      editedLocally: true,
      localBlocks: [
        { pointer: "/pages/1/tree/0" },
        { pointer: "/pages/1/tree/2" },
      ],
    }),
  }),
  mockupPage({ id: "invoices", title: "Invoices", built: copyOf() }),
  mockupPage({
    id: "leads",
    title: "Leads",
    built: copyOf({ builtChanged: true, current: "v2" }),
  }),
  mockupPage({
    id: "lead",
    title: "Lead",
    built: copyOf({ builtChanged: true, editedLocally: true }),
  }),
  mockupPage({
    id: "stock",
    title: "Stock",
    built: copyOf({
      unreadable: { reason: "not_found", message: "the builder has none" },
    }),
  }),
  mockupPage({ id: "poster", title: "Poster", custom: true }),
];

const STATUSES = {
  customers: "to_create",
  quote: "edited_locally",
  invoices: "matches",
  leads: "built_changed",
  lead: "both_changed",
  stock: "unreachable",
  poster: undefined,
};

describe("the build status of each page on the Overview", () => {
  let viewer: MountedViewer;
  const { find, findAll } = overviewDriver(() => viewer);

  const frame = (id: string) =>
    find(`[data-dms-mockup-overview-frame="${id}"]`);
  const statuses = () =>
    Object.fromEntries(
      Object.keys(STATUSES).map((id) => [
        id,
        find(
          `[data-dms-mockup-overview-frame="${id}"] [data-dms-mockup-build-state]`,
        )?.dataset.dmsMockupBuildState,
      ]),
    );
  const pagesWithOpenTip = () =>
    findAll("[data-tooltip][open='true']").map(
      (tip) =>
        tip.closest<HTMLElement>("[data-dms-mockup-overview-frame]")?.dataset
          .dmsMockupOverviewFrame,
    );
  const counts = () =>
    Object.fromEntries(
      findAll("[data-dms-mockup-topbar] [data-dms-mockup-build-count]").map(
        (entry): [string, string] => [
          entry.dataset.dmsMockupBuildCount ?? "",
          entry.textContent.trim(),
        ],
      ),
    );

  async function mount(query: Record<string, string> = {}): Promise<void> {
    ({ viewer } = await mountOverviewViewer(0, [], query, pages()));
    await flush();
  }

  afterEach(() => {
    viewer.unmount();
    localStorage.clear();
    vi.unstubAllGlobals();
  });

  it("shows on every page a build handles, by category and by domain, and on none it does not (fails when a page to create stays bare, a grouping drops the statuses, or a sketch page promises a build)", async () => {
    await mount();
    expect(statuses()).toEqual(STATUSES);

    findAll('[data-dms-mockup-overview-grouping] [role="radio"]')
      .find(({ textContent }) => textContent.includes("domain"))
      ?.click();
    await flush();

    expect(statuses()).toEqual(STATUSES);
  });

  it("describes the frame by what the build does with its page, counting the blocks changed here, and opens that tooltip while the frame has the focus (fails when only a pointer reaches it, or a second page's stays open)", async () => {
    await mount();
    expect(pagesWithOpenTip()).toEqual([]);

    frame("quote")?.focus();
    await flush();

    const badge = document.getElementById(
      frame("quote")?.getAttribute("aria-describedby") ?? "",
    );
    expect(badge?.getAttribute("aria-label")).toBe(
      "dms.mockup.built_status_edited_locally. dms.mockup.built_hint_edited_locally 2",
    );
    expect(pagesWithOpenTip()).toEqual(["quote"]);

    frame("leads")?.focus();
    await flush();
    expect(pagesWithOpenTip()).toEqual(["leads"]);
  });

  it("counts in the top bar the pages to act on, and the identical ones only when no other is left (fails when the count hides a conflict, or a mockup in sync shows nothing)", async () => {
    await mount();
    expect(counts()).toEqual({
      to_create: "1",
      edited_locally: "1",
      built_changed: "1",
      both_changed: "1",
      unreachable: "1",
    });

    await viewer.publish(
      "state",
      mockupState({
        revision: 2,
        pages: [
          mockupPage({ id: "invoices", title: "Invoices", built: copyOf() }),
        ],
      }),
    );
    expect(counts()).toEqual({ matches: "1" });
  });

  it("leaves the top bar to the open page's own status once a page opens (fails when the count of the diagram stays beside it)", async () => {
    await mount({ page: "leads" });

    expect(counts()).toEqual({});
    expect(
      find("[data-dms-mockup-topbar] [data-dms-mockup-built-status]")?.dataset
        .dmsMockupBuiltStatus,
    ).toBe("built_changed");
  });
});
