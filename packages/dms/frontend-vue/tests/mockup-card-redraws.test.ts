// @vitest-environment jsdom
import { reactive } from "vue";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { forgetUnproductiveRedraws } from "../layers/dms-ui/app/entries/mockups/useMockupCardRedraws";
import { isCardImageStale } from "../layers/dms-ui/app/entries/utils/mockupCardImage";
import {
  type CardRow,
  cardRow,
  FakeCardBackend,
  FIRST_PAGE,
} from "./helpers/mockup-card-backend";
import {
  authFetch,
  card,
  CAPTURED,
  currentImage,
  i18n,
  LOCALE,
  mountCards,
  refresh,
  unmountCards,
} from "./helpers/mockup-cards-runtime";
import { fakeFingerprint } from "./helpers/mockup-design-fingerprint";
import { liveFrames } from "./helpers/mockup-overview";
import { flush } from "./helpers/mockup-runtime";

const OLD = "2026-11-12T09:00:00.000Z";
const LAYOUT = [
  { path: "block-0", rect: { x: 0, y: 100, width: 400, height: 200 } },
];

let backend: FakeCardBackend;

/** The hidden frames the list booted to redraw the images, as the cards' own page holds them. */
const frames = liveFrames(
  (selector) => document.querySelector<HTMLElement>(selector),
  (selector) => [...document.querySelectorAll<HTMLElement>(selector)],
  (name) => `[data-dms-mockup-card-capture="${name}"]`,
);

/** The mockups with a frame running now, in name order. */
const running = () =>
  [...document.querySelectorAll("[data-dms-mockup-card-capture]")]
    .flatMap(
      (frame) => frame.getAttribute("data-dms-mockup-card-capture") ?? [],
    )
    .sort((left, right) => left.localeCompare(right));

const iframeOf = (name: string) =>
  document
    .querySelector(`[data-dms-mockup-card-capture="${name}"]`)
    ?.querySelector("iframe");

/** Serves `rows` and mounts the list on them, which a refresh reads again from the server. */
async function mountOn(...rows: CardRow[]): Promise<HTMLElement> {
  return mountBackend(new FakeCardBackend(rows));
}

/** Mounts the list on `served`, which a refresh reads again. */
async function mountBackend(served: FakeCardBackend): Promise<HTMLElement> {
  backend = served;
  const items = reactive(backend.list());
  authFetch.mockImplementation(backend.answer);
  refresh.mockImplementation(async () => {
    items.splice(0, items.length, ...backend.list());
  });
  return mountCards(items);
}

/** Waits for the list to boot the frame of `name`, whose preview then says it is ready, and hands it its page. */
async function booted(name: string): Promise<Window> {
  await vi.waitFor(() => expect(iframeOf(name)).toBeTruthy());
  await frames.bootLive();
  const target = iframeOf(name)?.contentWindow;
  if (!target) throw new Error(`${name} has no frame`);
  await vi.waitFor(() =>
    expect(
      frames.postedTo(target).messages.some(({ type }) => type === "render"),
    ).toBe(true),
  );
  return target;
}

/** The preview draws the page of `name` and, asked for its image, answers with `image`. */
async function drawn(
  name: string,
  image: Blob | string = new Blob([name], { type: "image/webp" }),
) {
  await booted(name);
  await frames.drawFrom(name, LAYOUT);
  await vi.waitFor(async () =>
    expect(await frames.answerCapture(name, image)).toBe(true),
  );
}

/** The preview cannot draw the page of `name` to an image. */
const undrawable = (name: string) => drawn(name, "the page did not settle");

const quiet = async () => {
  await new Promise((resolve) => setTimeout(resolve, 40));
  await flush();
};
const thumbnail = (root: HTMLElement, name: string) =>
  card(root, name).querySelector("[data-dms-mockup-thumbnail]");
const stateOf = (root: HTMLElement, name: string) =>
  thumbnail(root, name)?.getAttribute("data-state");
const pillOf = (root: HTMLElement, name: string) =>
  card(root, name).querySelector("[data-dms-mockup-updating]");
const imageOf = (root: HTMLElement, name: string) =>
  card(root, name).querySelector("[data-dms-mockup-thumbnail-image]");
const placeholderOf = (root: HTMLElement, name: string) =>
  card(root, name).querySelector("[data-dms-mockup-thumbnail-placeholder]");
const isDimmed = (image: Element | null | undefined) =>
  image?.parentElement?.classList.contains("opacity-55");

const outOfDate = {
  light: { capturedAt: OLD, isCurrent: false, locale: LOCALE },
};

beforeEach(() => {
  forgetUnproductiveRedraws();
  vi.stubGlobal("useTranslation", () => ({
    processI18n: (text: string) => text,
  }));
});

afterEach(() => {
  i18n.global.locale.value = LOCALE;
  document.documentElement.classList.remove("dark");
});

describe("redrawing the card images that are out of date", () => {
  it("runs two redraws at once, in the list's order, and starts the next as one ends (fails on every card redrawn at once, which boots a live frame of the app for each, or one at a time, which leaves a list of cards out of date for as long as each takes)", async () => {
    const names = ["a", "b", "c", "d", "e"];
    const root = await mountOn(...names.map((name) => cardRow(name)));

    await vi.waitFor(() => expect(running()).toEqual(["a", "b"]));
    await quiet();
    expect(running()).toEqual(["a", "b"]);
    expect(backend.stateReads.sort()).toEqual(["a", "b"]);

    await drawn("a");
    await vi.waitFor(() => expect(running()).toEqual(["b", "c"]));

    const peak = { frames: 0 };
    const watching = setInterval(() => {
      peak.frames = Math.max(peak.frames, running().length);
    }, 1);
    for (const name of ["b", "c", "d", "e"]) await drawn(name);
    await vi.waitFor(() => expect(backend.uploads).toHaveLength(5));
    clearInterval(watching);

    expect(peak.frames).toBeLessThanOrEqual(2);
    expect(backend.uploads.map(({ name }) => name).sort()).toEqual(names);
    await vi.waitFor(() => expect(running()).toEqual([]));
    expect(root.querySelector("[data-dms-mockup-card-captures]")).toBeNull();
  });

  it("keeps the old image of a card the server judges out of date, dimmed under an Updating pill, until the new one is stored (fails on a stale image shown as if it were current, hidden while it is redrawn, a pill on a card that is up to date, or an image that is not read again once the redraw stored a new one)", async () => {
    const root = await mountOn(
      cardRow("old", { captures: outOfDate }),
      cardRow("fresh", { captures: { light: currentImage() } }),
    );

    const stale = imageOf(root, "old");
    expect(stale?.getAttribute("src")).toBe(
      `http://backend/api/mockup/old/capture?scheme=light&v=${encodeURIComponent(OLD)}`,
    );
    expect(isDimmed(stale)).toBe(true);
    expect(pillOf(root, "old")?.textContent?.trim()).toBe("Updating");
    expect(stateOf(root, "old")).toBe("drawing");
    expect(pillOf(root, "fresh")).toBeNull();
    expect(isDimmed(imageOf(root, "fresh"))).toBe(false);

    await drawn("old");
    await vi.waitFor(() => expect(pillOf(root, "old")).toBeNull());

    const redrawn = imageOf(root, "old");
    expect(redrawn?.getAttribute("src")).toContain("v=2026-11-14T10");
    expect(isDimmed(redrawn)).toBe(false);
    expect(stateOf(root, "old")).toBe("fresh");
    expect(refresh).toHaveBeenCalled();
  });

  it("shows a card still waiting its turn as out of date too, with the old image dimmed or the placeholder under the pill (fails on a queued card that looks current until its redraw begins)", async () => {
    const root = await mountOn(
      cardRow("a"),
      cardRow("b"),
      cardRow("waiting", { captures: outOfDate }),
      cardRow("empty"),
    );
    await vi.waitFor(() => expect(running()).toEqual(["a", "b"]));

    expect(stateOf(root, "waiting")).toBe("stale");
    expect(pillOf(root, "waiting")).not.toBeNull();
    expect(isDimmed(imageOf(root, "waiting"))).toBe(true);
    expect(stateOf(root, "empty")).toBe("stale");
    expect(pillOf(root, "empty")).not.toBeNull();
    expect(placeholderOf(root, "empty")).not.toBeNull();
  });

  it("uploads the image with the page, the drawing and design it shows, and the scheme and language it was drawn in (fails on an upload the server refuses, or one that leaves the scheme or the language to the server, which does not know them)", async () => {
    await mountOn(cardRow("shop"));

    await drawn("shop");
    await vi.waitFor(() => expect(backend.uploads).toHaveLength(1));

    const [upload] = backend.uploads;
    expect(upload?.query).toEqual({
      page: FIRST_PAGE,
      drawing: "drawing-shop",
      design: fakeFingerprint(1),
      scheme: "light",
      locale: LOCALE,
    });
    expect(upload?.body).toBeInstanceOf(Blob);
  });

  it("hands the frame the first page of the mockup in the scheme of the dashboard, hidden from the page and from assistive technology yet laid out (fails on a frame that draws another page or scheme, or one removed from the layout with display none, which a browser does not draw)", async () => {
    const root = await mountOn(cardRow("shop"));

    const target = await booted("shop");

    const render = frames
      .postedTo(target)
      .messages.findLast(({ type }) => type === "render");
    expect(render).toMatchObject({ type: "render", theme: "light" });
    expect(iframeOf("shop")?.getAttribute("title")).toBe("Preview of Home");
    const hidden = root.querySelector("[data-dms-mockup-card-captures]");
    expect(hidden?.getAttribute("aria-hidden")).toBe("true");
    expect(hidden?.hasAttribute("inert")).toBe(true);
    expect(hidden?.classList.contains("invisible")).toBe(true);
    expect(hidden?.classList.contains("hidden")).toBe(false);
    expect(hidden?.contains(card(root, "shop"))).toBe(false);
  });
});

describe("a redraw that gives no image", () => {
  it.each([
    ["the live preview cannot draw the page", async () => undrawable("broken")],
    [
      "the server refuses the image, as for a mockup that changed meanwhile",
      async () => {
        backend.refusesUploads = true;
        await drawn("broken");
      },
    ],
  ])(
    "deletes the old image of the scheme and shows the placeholder when %s, and does not draw it again (fails on a stale image left on the card, which no longer matches the mockup, a delete that was never sent, or a redraw that loops on a mockup it cannot draw)",
    async (_, fail) => {
      const root = await mountOn(cardRow("broken", { captures: outOfDate }));

      await fail();
      await vi.waitFor(() => expect(running()).toEqual([]));

      expect(backend.deletions).toEqual([{ name: "broken", scheme: "light" }]);
      expect(backend.rows.get("broken")?.captures).toEqual({});
      expect(stateOf(root, "broken")).toBe("failed");
      expect(imageOf(root, "broken")).toBeNull();
      expect(placeholderOf(root, "broken")).not.toBeNull();
      expect(pillOf(root, "broken")).toBeNull();

      await refresh();
      await quiet();
      expect(backend.stateReads).toEqual(["broken"]);
      expect(running()).toEqual([]);
    },
  );

  it("deletes the image when the mockup's state cannot be read, and when it has no first page to draw (fails on a card left with a stale image, or a frame booted for a mockup that has nothing to draw)", async () => {
    const root = await mountBackend(
      new FakeCardBackend(
        [
          cardRow("gone", { captures: outOfDate }),
          cardRow("blank", { captures: outOfDate }),
        ],
        { unreadable: ["gone"], withoutPage: ["blank"] },
      ),
    );

    await vi.waitFor(() => expect(backend.deletions).toHaveLength(2));
    await vi.waitFor(() => {
      expect(stateOf(root, "gone")).toBe("failed");
      expect(stateOf(root, "blank")).toBe("failed");
    });

    expect(backend.deletions.map(({ name }) => name).sort()).toEqual([
      "blank",
      "gone",
    ]);
    expect(backend.uploads).toEqual([]);
    expect(document.querySelector("iframe")).toBeNull();
    expect(placeholderOf(root, "gone")).not.toBeNull();
    expect(imageOf(root, "blank")).toBeNull();
  });

  it("draws a mockup again once its spec changed since the redraw that failed (fails on a mockup never drawn again for the whole session after one failure)", async () => {
    const root = await mountOn(cardRow("shop"));
    await undrawable("shop");
    await vi.waitFor(() => expect(stateOf(root, "shop")).toBe("failed"));

    backend.edit("shop", "2026-11-14T08:00:00.000Z");
    await refresh();

    await vi.waitFor(() => expect(running()).toEqual(["shop"]));
    expect(backend.stateReads).toEqual(["shop", "shop"]);
  });
});

describe("which cards are redrawn", () => {
  it("redraws no card whose image of the dashboard's scheme is current and was drawn in the dashboard's language, nor a mockup with no page to draw, whatever the other scheme holds (fails on every card redrawn at each visit, which keeps a frame of the app booting for images that are right, or a mockup with nothing to draw redrawn)", async () => {
    const root = await mountOn(
      cardRow("current", { captures: { light: currentImage() } }),
      cardRow("both", {
        captures: { light: currentImage(), dark: currentImage() },
      }),
      cardRow("empty", { pages: 0 }),
    );

    await quiet();

    expect(document.querySelector("iframe")).toBeNull();
    expect(authFetch).not.toHaveBeenCalled();
    expect(root.querySelector("[data-dms-mockup-card-captures]")).toBeNull();
    expect(stateOf(root, "current")).toBe("fresh");
    expect(pillOf(root, "current")).toBeNull();
    expect(stateOf(root, "empty")).toBe("fresh");
    expect(placeholderOf(root, "empty")).not.toBeNull();
  });

  it("marks a card out of date when the dashboard's language changes, though the server still judges its image current, and redraws it in the new language (fails on a card judged by the server alone, which does not know the dashboard's language)", async () => {
    const root = await mountOn(
      cardRow("shop", { captures: { light: currentImage() } }),
    );
    await quiet();
    expect(stateOf(root, "shop")).toBe("fresh");

    i18n.global.locale.value = "fr";

    await vi.waitFor(() => expect(running()).toEqual(["shop"]));
    expect(pillOf(root, "shop")).not.toBeNull();
    expect(stateOf(root, "shop")).toBe("drawing");
    await drawn("shop");
    await vi.waitFor(() => expect(backend.uploads).toHaveLength(1));
    expect(backend.uploads[0]?.query?.locale).toBe("fr");
    await vi.waitFor(() => expect(stateOf(root, "shop")).toBe("fresh"));
  });

  it("redraws a card for the dark scheme when the dashboard goes dark and the card has no dark image yet, and uploads it as the dark image (fails on cards judged by their light image only, or a dark drawing stored as the light image)", async () => {
    const root = await mountOn(
      cardRow("shop", { captures: { light: currentImage() } }),
    );
    await quiet();
    expect(document.querySelector("iframe")).toBeNull();

    document.documentElement.classList.add("dark");

    const target = await booted("shop");
    expect(
      frames
        .postedTo(target)
        .messages.findLast(({ type }) => type === "render"),
    ).toMatchObject({ theme: "dark" });
    expect(stateOf(root, "shop")).toBe("drawing");
    await drawn("shop");
    await vi.waitFor(() => expect(backend.uploads).toHaveLength(1));
    expect(backend.uploads[0]?.query?.scheme).toBe("dark");
    await vi.waitFor(() => expect(stateOf(root, "shop")).toBe("fresh"));
    expect(imageOf(root, "shop")?.getAttribute("src")).toContain("scheme=dark");
  });

  it("stops what is queued and what runs once the list is gone (fails on a queue that keeps booting frames for a page nobody sees, or an image uploaded after the user left)", async () => {
    await mountOn(...["a", "b", "c", "d"].map((name) => cardRow(name)));
    await booted("a");
    await booted("b");
    await frames.drawFrom("a", LAYOUT);

    unmountCards();
    await quiet();

    expect(running()).toEqual([]);
    expect(backend.uploads).toEqual([]);
    expect(backend.deletions).toEqual([]);
    expect(backend.stateReads.sort()).toEqual(["a", "b"]);
  });
});

describe("whether a card image is out of date", () => {
  const image = (overrides: Partial<ReturnType<typeof currentImage>> = {}) => ({
    ...currentImage(),
    ...overrides,
  });
  const mockup = (captures: CardRow["captures"], pages = 2) => ({
    pages,
    captures,
  });

  it("is out of date for the dashboard's scheme when the mockup has pages and that scheme's image is missing, not current, or drawn in another language (fails on a scheme read from the other image, a verdict left to the server alone, or a language never compared)", () => {
    expect(isCardImageStale(mockup({}), "light", "en")).toBe(true);
    expect(isCardImageStale(mockup({ dark: image() }), "light", "en")).toBe(
      true,
    );
    expect(
      isCardImageStale(
        mockup({ light: image({ isCurrent: false }) }),
        "light",
        "en",
      ),
    ).toBe(true);
    expect(isCardImageStale(mockup({ light: image() }), "light", "fr")).toBe(
      true,
    );
    expect(
      isCardImageStale(
        mockup({ light: { capturedAt: CAPTURED, isCurrent: true } }),
        "light",
        "en",
      ),
    ).toBe(true);
  });

  it("is current when the image of the dashboard's scheme is current and in the dashboard's language, and a mockup with no page has nothing to draw (fails on a current image redrawn, or an empty mockup redrawn at every visit)", () => {
    expect(isCardImageStale(mockup({ light: image() }), "light", "en")).toBe(
      false,
    );
    expect(isCardImageStale(mockup({ dark: image() }), "dark", "en")).toBe(
      false,
    );
    expect(isCardImageStale(mockup({}, 0), "light", "en")).toBe(false);
  });
});
