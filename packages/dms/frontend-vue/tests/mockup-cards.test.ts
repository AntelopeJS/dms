// @vitest-environment jsdom
import { nextTick } from "vue";
import { afterEach, expect, it, vi } from "vitest";
import {
  clearMockupCaptures,
  pageCapture,
  storePageCapture,
} from "../layers/dms-ui/app/entries/utils/mockupCaptures";
import { scrollAllIntoView } from "./helpers/fake-observers";
import { stubObjectUrls } from "./helpers/object-urls";
import {
  authFetch,
  built,
  card,
  draft,
  bare,
  en,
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
  ).toBe("/mockup?name=bike-rental");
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
  ).toBe("/mockup?name=bike-rental");
  expect(
    card(root, "stations-map")
      .querySelector("[data-dms-mockup-open]")
      ?.getAttribute("href"),
  ).toBe("/mockup?name=stations-map");
  expect(
    card(root, "stations-map").querySelectorAll("[data-dms-mockup-page]"),
  ).toHaveLength(0);
});

it("draws no card for a row that is not a summary, nor for a built page that leaves the dashboard (fails on a link drawn from a built page whose path left the dashboard, or a malformed row that throws instead of being skipped)", async () => {
  const leaving = {
    ...built,
    name: "leaving",
    builtPages: [{ path: "//evil.example", title: "Evil", changed: false }],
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

it("shows each card's stored image at its own versioned URL, and a placeholder where a mockup has none, without loading any page (fails on a live frame, a read of the mockup, every card handed the same image, or an image for a mockup with no capture)", async () => {
  const captured = { ...built, capturedAt: "2026-11-13T11:00:00.000Z" };
  const others = Array.from({ length: 18 }, (_, index) => ({
    ...bare,
    name: `mockup-${index}`,
  }));

  const root = await mountCards([captured, draft, ...others]);

  expect(
    card(root, "bike-rental")
      .querySelector("[data-dms-mockup-thumbnail-image]")
      ?.getAttribute("src"),
  ).toBe(
    `http://backend/api/mockup/bike-rental/capture?v=${encodeURIComponent("2026-11-13T11:00:00.000Z")}`,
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

it("badges a built mockup with a changed page Out of sync (fails on keeping it Built)", async () => {
  const drifted = {
    ...built,
    name: "drifted",
    builtPages: [
      { path: "/bikes", title: "Bikes", pageId: "bikes", changed: true },
      { path: "/stock", title: "Stock", changed: false },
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

it("offers Sync from build on every built page a mockup page links to, changed or not, none on a page no mockup page links to, and a warning tone only on the changed one (fails on offering it only for a changed page, for a page with no `pageId`, or on the same tone for both)", async () => {
  const drifted = {
    ...built,
    name: "drifted",
    builtPages: [
      { path: "/bikes", title: "Bikes", pageId: "bikes", changed: true },
      {
        path: "/bikes/new",
        title: "/bikes/new",
        pageId: "new",
        changed: false,
      },
      { path: "/stock", title: "Stock", changed: true },
      { path: "/docks", title: "Docks", changed: false },
    ],
  };
  const root = await mountCards([drifted]);

  const rows = [
    ...card(root, "drifted").querySelectorAll("[data-dms-mockup-page]"),
  ].flatMap((link) => link.closest("li") ?? []);
  expect(
    rows.map((row) => [
      row.querySelector("[data-dms-mockup-page]")?.getAttribute("href"),
      row.querySelector("[data-dms-mockup-resync]")?.textContent?.trim(),
    ]),
  ).toEqual([
    ["/bikes", "Sync from build"],
    ["/bikes/new", "Sync from build"],
    ["/stock", undefined],
    ["/docks", undefined],
  ]);
  const [changed, unchanged] = rows.map((row) =>
    row.querySelector("[data-dms-mockup-resync]"),
  );
  expect(changed?.getAttribute("data-color")).toBe("warning");
  expect(unchanged?.getAttribute("data-color")).toBe("neutral");
});

it("syncs an unchanged page from its build, replacing its mockup page and opening it (fails on stopping at the first answer when the page did not change, replacing with another path or digest, or syncing into another mockup)", async () => {
  const synced = {
    ...built,
    name: "synced",
    builtPages: [
      { path: "/bikes", title: "Bikes", pageId: "bikes", changed: false },
    ],
  };
  const root = await mountCards([synced]);
  authFetch.mockReset();
  authFetch
    .mockResolvedValueOnce({
      url: "/mockup?name=synced",
      stale: false,
      digest: "d1",
    })
    .mockResolvedValueOnce({ url: "/mockup?name=synced&page=bikes" });

  card(root, "synced")
    .querySelector("[data-dms-mockup-resync]")
    ?.dispatchEvent(new MouseEvent("click"));
  await vi.waitFor(() => expect(navigateTo).toHaveBeenCalled());

  expect(authFetch.mock.calls.map(([, options]) => options?.body)).toEqual([
    { path: "/bikes", mockup: "synced" },
    { path: "/bikes", mockup: "synced", replace: true, digest: "d1" },
  ]);
  expect(navigateTo).toHaveBeenCalledWith("/mockup?name=synced&page=bikes");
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
