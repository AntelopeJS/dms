// @vitest-environment jsdom
import { nextTick } from "vue";
import { afterEach, expect, it, vi } from "vitest";
import {
  clearMockupCaptures,
  pageCapture,
  storePageCapture,
} from "../layers/dms-ui/app/entries/utils/mockupCaptures";
import type { MockupBuiltRelation } from "../layers/dms-ui/app/entries/utils/mockupBuilt";
import { scrollAllIntoView } from "./helpers/fake-observers";
import { stubObjectUrls } from "./helpers/object-urls";
import {
  authFetch,
  built,
  CAPTURED,
  card,
  confirm,
  currentImage,
  draft,
  bare,
  en,
  LOCALE,
  mountCards,
  navigateTo,
  partial,
  text,
  UPDATED,
  unmountCards,
} from "./helpers/mockup-cards-runtime";

const urls = stubObjectUrls();
const image = (name: string) => new Blob([name], { type: "image/webp" });

afterEach(() => {
  ["gone", "bike-rental"].forEach(clearMockupCaptures);
});

it("badges a draft Draft, a mockup built into only some pages with its progress, and a fully built one Built (fails on a status derived from the source instead of the row's `status`, pages a build left out counted as built, or Draft coloured like Built)", async () => {
  const root = await mountCards([built, draft, bare, partial]);

  expect(text(card(root, "bike-partial"), "[data-dms-mockup-status]")).toBe(
    "2 of 5 pages built",
  );
  expect(
    card(root, "bike-partial")
      .querySelector("[data-dms-mockup-status]")
      ?.getAttribute("data-color"),
  ).toBe("info");

  expect(text(card(root, "staff-planning"), "[data-dms-mockup-status]")).toBe(
    "Draft",
  );
  expect(
    card(root, "staff-planning")
      .querySelector("[data-dms-mockup-status]")
      ?.getAttribute("data-color"),
  ).toBe("neutral");
  expect(text(card(root, "bike-rental"), "[data-dms-mockup-status]")).toBe(
    "Built",
  );
  expect(
    card(root, "bike-rental")
      .querySelector("[data-dms-mockup-status]")
      ?.getAttribute("data-color"),
  ).toBe("success");
  expect(text(card(root, "stations-map"), "[data-dms-mockup-status]")).toBe(
    "Draft",
  );
  expect(
    card(root, "stations-map")
      .querySelector("[data-dms-mockup-status]")
      ?.getAttribute("data-color"),
  ).toBe("neutral");
});

it('writes the meta line from the parts a mockup has, pluralised (fails on printing an absent part as "from undefined", or "1 page" left unpluralised)', async () => {
  const root = await mountCards([built, draft, bare]);

  expect(text(card(root, "bike-rental"), "[data-dms-mockup-meta]")).toBe(
    "2 pages · from Claude Code",
  );
  expect(text(card(root, "stations-map"), "[data-dms-mockup-meta]")).toBe(
    "1 page · from the chat",
  );
  expect(text(card(root, "staff-planning"), "[data-dms-mockup-meta]")).toBe(
    "2 pages",
  );
});

it("badges the open comments of a mockup that has some, pluralised, and none for one that has none (fails on badging a count of zero, reading the count from the wrong field, or an unpluralised count)", async () => {
  const single = { ...draft, name: "one-note", openComments: 1 };
  const root = await mountCards([built, draft, single]);

  expect(text(card(root, "stations-map"), "[data-dms-mockup-comments]")).toBe(
    "2 open comments",
  );
  expect(text(card(root, "one-note"), "[data-dms-mockup-comments]")).toBe(
    "1 open comment",
  );
  expect(
    card(root, "bike-rental").querySelector("[data-dms-mockup-comments]"),
  ).toBeNull();
});

it("says when a mockup last changed, relative to now, with its exact time (fails on an age worded from another field than the spec's last change, or a missing machine-readable time)", async () => {
  const root = await mountCards([built]);

  const updated = card(root, "bike-rental").querySelector(
    "[data-dms-mockup-updated]",
  );
  expect(updated?.textContent).toBe("Updated 2h ago");
  expect(updated?.getAttribute("datetime")).toBe(UPDATED);
});

it("titles a card with its title, or its name when it has none (fails on a card titled with its name despite having a title, or an untitled card left without any)", async () => {
  const root = await mountCards([built, draft]);

  expect(text(card(root, "bike-rental"), "[data-dms-mockup-open]")).toBe(
    "Bike rental",
  );
  expect(text(card(root, "stations-map"), "[data-dms-mockup-open]")).toBe(
    "stations-map",
  );
});

it("opens the mockup on its Overview, its link naming no page (fails on a card opening a mockup on one of its pages, since a URL without `?page=` is the Overview)", async () => {
  const root = await mountCards([built, draft]);

  expect(
    card(root, "bike-rental")
      ?.querySelector("[data-dms-mockup-open]")
      ?.getAttribute("href"),
  ).toBe("/studio/bike-rental");
});

it("links each built page by its stored path, the card to its viewer, and a draft to no page (fails on a built page linked by its title, pages listed for a draft, or page links nested in the card's own link, an anchor in an anchor the browser cannot make separately clickable)", async () => {
  const root = await mountCards([built, draft]);

  const pages = [
    ...card(root, "bike-rental").querySelectorAll("[data-dms-mockup-page]"),
  ];
  expect(
    pages.map((link) => [link.textContent?.trim(), link.getAttribute("href")]),
  ).toEqual([
    ["Bikes", "/bikes"],
    ["/bikes/new", "/bikes/new"],
  ]);
  expect(
    pages.every((link) => link.closest("[data-dms-mockup-open]") === null),
  ).toBe(true);
  expect(
    card(root, "bike-rental")
      .querySelector("[data-dms-mockup-open]")
      ?.getAttribute("href"),
  ).toBe("/studio/bike-rental");
  expect(
    card(root, "stations-map")
      .querySelector("[data-dms-mockup-open]")
      ?.getAttribute("href"),
  ).toBe("/studio/stations-map");
  expect(
    card(root, "stations-map").querySelectorAll("[data-dms-mockup-page]"),
  ).toHaveLength(0);
});

it("draws no card for a row that is not a summary, nor for a built page that leaves the dashboard (fails on a link drawn from a built page whose path left the dashboard, or a malformed row that throws instead of being skipped)", async () => {
  const leaving = {
    ...built,
    name: "leaving",
    builtPages: [{ path: "//evil.example", title: "Evil" }],
  };
  const root = await mountCards([
    built,
    leaving,
    { name: 7 },
    null,
    "desk",
    { ...draft, name: "no-count", pages: undefined },
  ]);

  expect(
    [...root.querySelectorAll("[data-dms-mockup-card]")].map((entry) =>
      entry.getAttribute("data-dms-mockup-card"),
    ),
  ).toEqual(["bike-rental"]);
  expect(root.querySelector('a[href^="//"]')).toBeNull();
});

it("shows a skeleton while the first answer is on its way, and the empty state once it is empty (fails on the empty state shown while the first answer is still coming, or a skeleton once the list is known to be empty)", async () => {
  const loading = await mountCards([], { firstPageLoading: true });
  expect(loading.textContent).not.toContain(en.dms.table.empty_title);
  expect(loading.querySelectorAll("li").length).toBeGreaterThan(0);
  unmountCards();

  const empty = await mountCards([]);
  expect(empty.textContent).toContain(en.dms.table.empty_title);
  expect(empty.querySelector("[data-dms-mockup-card]")).toBeNull();
});

it("shows each card's stored image of the dashboard's scheme at its own versioned URL, and a placeholder where a mockup has no page to draw, without loading any page (fails on a live frame, a read of the mockup, every card handed the same image, the image of the other scheme, or an image for a mockup with none)", async () => {
  const captured = {
    ...built,
    captures: {
      light: currentImage("2026-11-13T11:00:00.000Z"),
      dark: currentImage("2026-11-13T12:00:00.000Z"),
    },
  };
  const empty = { ...bare, pages: 0, captures: {} };
  const others = Array.from({ length: 18 }, (_, index) => ({
    ...empty,
    name: `mockup-${index}`,
  }));

  const root = await mountCards([
    captured,
    { ...draft, pages: 0, captures: {} },
    ...others,
  ]);

  expect(
    card(root, "bike-rental")
      .querySelector("[data-dms-mockup-thumbnail-image]")
      ?.getAttribute("src"),
  ).toBe(
    `http://backend/api/mockup/bike-rental/capture?scheme=light&v=${encodeURIComponent("2026-11-13T11:00:00.000Z")}`,
  );
  const placeholders = root.querySelectorAll(
    "[data-dms-mockup-thumbnail-placeholder]",
  );
  expect(placeholders).toHaveLength(19);
  expect(card(root, "stations-map").querySelector("img, iframe")).toBeNull();
  expect(root.querySelectorAll("[data-dms-mockup-card]")).toHaveLength(20);
  expect(root.querySelector("iframe")).toBeNull();
  scrollAllIntoView();
  await nextTick();
  expect(authFetch).not.toHaveBeenCalled();
});

it("draws no card for a row whose stored images are not the images of a light and a dark scheme (fails on a row with a malformed capture drawn, or thrown on)", async () => {
  const malformed = [
    { ...bare, name: "no-captures", captures: undefined },
    { ...bare, name: "no-time", captures: { light: { isCurrent: true } } },
    {
      ...bare,
      name: "no-verdict",
      captures: { dark: { capturedAt: CAPTURED, locale: LOCALE } },
    },
    { ...bare, name: "legacy", capturedAt: CAPTURED, captures: undefined },
  ];

  const root = await mountCards([built, ...malformed]);

  expect(
    [...root.querySelectorAll("[data-dms-mockup-card]")].map((entry) =>
      entry.getAttribute("data-dms-mockup-card"),
    ),
  ).toEqual(["bike-rental"]);
});

/** How a page stands against the built page it copies at `ref`, in sync unless `overrides` says otherwise. */
function copyOf(
  ref: string,
  overrides: Partial<MockupBuiltRelation> = {},
): MockupBuiltRelation {
  return {
    kind: "copy",
    ref,
    recorded: "v1",
    current: "v1",
    builtChanged: false,
    editedLocally: false,
    localBlocks: [],
    ...overrides,
  };
}

it("badges a built mockup whose built page changed since Out of sync (fails on keeping it Built)", async () => {
  const drifted = {
    ...built,
    name: "drifted",
    relatedPages: [
      {
        id: "bikes",
        title: "Bikes",
        built: copyOf("/bikes", { builtChanged: true }),
      },
    ],
  };
  const root = await mountCards([drifted]);

  expect(text(card(root, "drifted"), "[data-dms-mockup-status]")).toBe(
    "Out of sync",
  );
  expect(
    card(root, "drifted")
      .querySelector("[data-dms-mockup-status]")
      ?.getAttribute("data-color"),
  ).toBe("warning");
});

it("offers Sync from build on Home copied into a draft and extended in it while its built page is unchanged, saying the mockup changed it (fails when the card offers it only on a built mockup, or once the built page changed)", async () => {
  const extended = {
    ...draft,
    name: "desk",
    relatedPages: [
      {
        id: "home",
        title: "Home",
        built: copyOf("/", {
          editedLocally: true,
          localBlocks: [
            {
              change: "added",
              pointer: "/pages/0/tree/1",
              type: "KpiCard",
              id: "promo",
            },
          ],
        }),
      },
    ],
  };
  const root = await mountCards([extended]);

  const row = card(root, "desk").querySelector(
    '[data-dms-mockup-related-page="home"]',
  );
  expect(
    row?.querySelector("[data-dms-mockup-page]")?.getAttribute("href"),
  ).toBe("/");
  expect(
    row?.querySelector("[data-dms-mockup-resync]")?.textContent?.trim(),
  ).toBe("Sync from build");
  expect(
    row
      ?.querySelector("[data-dms-mockup-page-built]")
      ?.getAttribute("aria-label"),
  ).toBe(
    "Changed here. 1 block added or changed in the mockup. The build updates the page in the app.",
  );
});

it("lists each built page once, joined to the mockup page related to it, a built page no mockup page relates to as a link alone, and shows the action disabled with its reason on a page the builder cannot read (fails on a related page listed twice, an action on an unrelated page, or an action that disappears)", async () => {
  const mixed = {
    ...built,
    name: "mixed",
    builtPages: [
      { path: "/bikes", title: "Bikes" },
      { path: "/docks", title: "Docks" },
    ],
    relatedPages: [
      { id: "bikes", title: "Bikes page", built: copyOf("/bikes") },
      {
        id: "gone",
        title: "Gone",
        built: copyOf("/gone", {
          unreadable: {
            reason: "not_found",
            message: "the builder has no page /gone",
          },
        }),
      },
    ],
  };
  const root = await mountCards([mixed]);

  const rows = [
    ...card(root, "mixed").querySelectorAll(
      'ul[aria-label="Built pages"] > li',
    ),
  ];
  expect(
    rows.map((row) => [
      row.querySelector("[data-dms-mockup-page]")?.getAttribute("href"),
      row.getAttribute("data-dms-mockup-related-page"),
      row.querySelector("[data-dms-mockup-resync]")?.hasAttribute("disabled"),
    ]),
  ).toEqual([
    ["/bikes", "bikes", false],
    ["/docks", null, undefined],
    ["/gone", "gone", true],
  ]);
  expect(
    rows[2]
      ?.querySelector("[data-dms-mockup-sync-blocked]")
      ?.getAttribute("title"),
  ).toBe("The builder has no such page.");
});

it("syncs a page of a mockup from its build once confirmed, listing what it loses, and opens it (fails on skipping the confirmation, syncing another page or mockup, or staying on the list)", async () => {
  const synced = {
    ...built,
    name: "synced",
    relatedPages: [
      {
        id: "bikes",
        title: "Bikes",
        built: copyOf("/bikes", {
          editedLocally: true,
          localBlocks: [
            {
              change: "added",
              pointer: "/pages/0/tree/1",
              type: "KpiCard",
              id: "promo",
            },
          ],
        }),
      },
    ],
  };
  const root = await mountCards([synced]);
  authFetch.mockReset();
  authFetch.mockResolvedValueOnce({ url: "/studio/synced?page=bikes" });

  card(root, "synced")
    .querySelector("[data-dms-mockup-resync]")
    ?.dispatchEvent(new MouseEvent("click"));
  await vi.waitFor(() => expect(navigateTo).toHaveBeenCalled());

  expect(confirm).toHaveBeenCalledTimes(1);
  expect(confirm.mock.calls[0]?.[0]).toMatchObject({
    title: "Sync Bikes from the build?",
  });
  expect(authFetch.mock.calls).toEqual([
    [
      "/api/mockup/sync-from-build",
      { method: "POST", body: { mockup: "synced", page: "bikes" } },
    ],
  ]);
  expect(navigateTo).toHaveBeenCalledWith("/studio/synced?page=bikes");
});

it("releases the captures of a mockup the full list no longer names once the cards mount, asking for the unfiltered list and not reading the page's rows (fails when a vanished mockup keeps its URLs, a listed one loses them, or the filtered page decides)", async () => {
  storePageCapture("gone", {
    page: "p1",
    scheme: "light",
    key: "k",
    image: image("gone"),
  });
  storePageCapture("bike-rental", {
    page: "p1",
    scheme: "light",
    key: "k",
    image: image("kept"),
  });
  authFetch.mockResolvedValue({ results: [built, draft] });

  await mountCards([draft]);

  await vi.waitFor(() =>
    expect(pageCapture("gone", "p1", "light")).toBeUndefined(),
  );
  expect(authFetch.mock.calls.map(([url]) => url)).toEqual(["/api/mockup"]);
  expect(pageCapture("bike-rental", "p1", "light")?.url).toBe("blob:test-2");
  expect(urls.revoked).toEqual(["blob:test-1"]);
});

it("releases nothing when the list cannot be read, or is not a list (fails when a failed or malformed answer is read as an empty list)", async () => {
  storePageCapture("gone", {
    page: "p1",
    scheme: "light",
    key: "k",
    image: image("gone"),
  });
  authFetch.mockRejectedValueOnce(new Error("offline"));

  await mountCards([built]);
  await vi.waitFor(() => expect(authFetch).toHaveBeenCalledTimes(1));
  await nextTick();
  unmountCards();

  authFetch.mockResolvedValueOnce({ results: "nope" });
  await mountCards([built]);
  await vi.waitFor(() => expect(authFetch).toHaveBeenCalledTimes(2));
  await nextTick();

  expect(pageCapture("gone", "p1", "light")?.url).toBe("blob:test-1");
  expect(urls.revoked).toEqual([]);
});

it("words the New mockup card for the one form that exists, not for a blank or example start (fails on a hint that still offers a template the form no longer has)", async () => {
  const root = await mountCards([built]);

  const card = root.querySelector("[data-dms-mockup-cards] > li");
  expect(text(card ?? root, "[data-dms-mockup-new]")).toBe(
    `${en.dms.mockup.new_title}${en.dms.mockup.new_hint}`,
  );
  expect(en.dms.mockup.new_hint).not.toMatch(/blank|example/i);
});

it("lists a mockup whose spec does not read, saying why, so it can still be deleted or written over (fails when the row is dropped as malformed or the reason is not shown)", async () => {
  const reason = "mockups/huge/spec.json is larger than 8388608 bytes";
  const root = await mountCards([
    draft,
    { ...draft, name: "huge", pages: 0, unreadable: reason },
  ]);

  expect(text(card(root, "huge"), "[data-dms-mockup-unreadable]")).toBe(reason);
  expect(
    card(root, "stations-map").querySelector("[data-dms-mockup-unreadable]"),
  ).toBe(null);
});

it("names a page whose title is a translation key by its translation, on the card and in the sync dialog (fails when the key is drawn)", async () => {
  confirm.mockResolvedValue(false);
  const keyed = {
    ...draft,
    name: "keyed",
    relatedPages: [
      {
        id: "home",
        title: "$dms.mockup.cancel",
        built: copyOf("/", { builtChanged: true }),
      },
    ],
  };
  const root = await mountCards([keyed]);

  const row = card(root, "keyed").querySelector(
    '[data-dms-mockup-related-page="home"]',
  );
  expect(text(row ?? root, "[data-dms-mockup-page]")).toBe(
    en.dms.mockup.cancel,
  );
  row?.querySelector<HTMLElement>("[data-dms-mockup-resync]")?.click();
  await nextTick();
  expect(confirm.mock.calls[0]?.[0].title).toContain(en.dms.mockup.cancel);
  expect(confirm.mock.calls[0]?.[0].title).not.toContain("$");
});
