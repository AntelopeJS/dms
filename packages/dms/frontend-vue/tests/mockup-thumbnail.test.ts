// @vitest-environment jsdom
import {
  createApp,
  defineComponent,
  h,
  nextTick,
  reactive,
  type App,
} from "vue";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import ui from "../layers/dms-ui/app/entries/i18n/locales/ui-en-GB.json";
import type { CardImageState } from "../layers/dms-ui/app/entries/utils/mockupCardImage";
import type { SketchScheme } from "../layers/dms-ui/app/entries/utils/sketch";

const { default: MockupThumbnail } =
  await import("../layers/dms-ui/app/entries/mockups/MockupThumbnail");

const CAPTURED_AT = "2026-11-13T10:00:00.000Z";

let app: App | undefined;
let host: HTMLElement;

beforeEach(() => {
  vi.stubGlobal("useDmsRuntimeConfig", () => ({
    public: { dms: { baseURL: "http://backend/" } },
  }));
  vi.stubGlobal("useI18n", () => ({
    t: (key: string) => (key === "dms.mockup.card_updating" ? "Updating" : key),
  }));
});

afterEach(() => {
  app?.unmount();
  host.remove();
  app = undefined;
  vi.unstubAllGlobals();
});

interface ThumbnailProps {
  name: string;
  scheme: SketchScheme;
  capturedAt?: string;
  state?: CardImageState;
}

async function mountThumbnail(props: ThumbnailProps): Promise<HTMLElement> {
  host = document.createElement("div");
  document.body.append(host);
  app = createApp(
    defineComponent({ setup: () => () => h(MockupThumbnail, props) }),
  );
  app.component("UIcon", defineComponent({ setup: () => () => h("span") }));
  app.component(
    "UBadge",
    defineComponent({
      setup:
        (_, { slots, attrs }) =>
        () =>
          h("span", attrs, slots.default?.()),
    }),
  );
  app.mount(host);
  await nextTick();
  return host;
}

const pill = (root: ParentNode) =>
  root.querySelector("[data-dms-mockup-updating]");
const placeholder = (root: ParentNode) =>
  root.querySelector("[data-dms-mockup-thumbnail-placeholder]");

it("shows the stored image of its scheme at its versioned URL on the API and loads no page (fails on a live frame, an image URL without the capture time, which a browser keeps after a refresh, one without the scheme, which the API refuses, or one not on the API's own origin, where the session cookie does not reach)", async () => {
  const root = await mountThumbnail({
    name: "bike rental",
    scheme: "dark",
    capturedAt: CAPTURED_AT,
  });

  const image = root.querySelector("img");
  expect(image?.getAttribute("src")).toBe(
    `http://backend/api/mockup/bike%20rental/capture?scheme=dark&v=${encodeURIComponent(CAPTURED_AT)}`,
  );
  expect(image?.getAttribute("alt")).toBe("");
  expect(root.querySelector("iframe")).toBeNull();
  expect(placeholder(root)).toBeNull();
  expect(pill(root)).toBeNull();
});

it("leaves a placeholder and no request when the mockup has no stored image (fails on an image of a mockup that has none, which the API answers 404)", async () => {
  const root = await mountThumbnail({ name: "demo", scheme: "light" });

  expect(root.querySelector("img")).toBeNull();
  expect(root.querySelector("iframe")).toBeNull();
  expect(placeholder(root)).not.toBeNull();
  expect(pill(root)).toBeNull();
});

it("falls back to the placeholder when the image cannot be loaded, and shows the next version again (fails on a broken image left on the card, or a failure remembered for the mockup instead of the version)", async () => {
  const props = reactive<ThumbnailProps>({
    name: "demo",
    scheme: "light",
    capturedAt: CAPTURED_AT,
  });
  const root = await mountThumbnail(props);

  root.querySelector("img")?.dispatchEvent(new Event("error"));
  await nextTick();

  expect(root.querySelector("img")).toBeNull();
  expect(placeholder(root)).not.toBeNull();

  const next = "2026-11-14T10:00:00.000Z";
  props.capturedAt = next;
  await nextTick();
  expect(root.querySelector("img")?.getAttribute("src")).toContain(
    encodeURIComponent(next),
  );
});

it.each(["stale", "drawing"] as const)(
  "keeps the old image of a %s card, dimmed, under an Updating pill (fails on a stale image shown at full strength with nothing to say it is out of date, on an image hidden while it is redrawn, or on a card with no pill)",
  async (state) => {
    const root = await mountThumbnail({
      name: "demo",
      scheme: "light",
      capturedAt: CAPTURED_AT,
      state,
    });

    const image = root.querySelector("[data-dms-mockup-thumbnail-image]");
    expect(image).not.toBeNull();
    expect(image?.parentElement?.classList.contains("opacity-55")).toBe(true);
    expect(pill(root)?.textContent?.trim()).toBe("Updating");
    expect(placeholder(root)).toBeNull();
  },
);

it("shows the placeholder under the Updating pill when a card being updated has no old image (fails on a pill with nothing under it but a broken image, or no pill where the card has no image yet)", async () => {
  const root = await mountThumbnail({
    name: "demo",
    scheme: "light",
    state: "stale",
  });

  expect(root.querySelector("img")).toBeNull();
  expect(placeholder(root)).not.toBeNull();
  expect(pill(root)?.textContent?.trim()).toBe("Updating");
});

it("shows a card whose redraw failed as a placeholder alone, whatever the list still says it holds (fails on the stale image left on the card, which no longer matches the mockup, or a pill on a card no redraw is working on)", async () => {
  const root = await mountThumbnail({
    name: "demo",
    scheme: "light",
    capturedAt: CAPTURED_AT,
    state: "failed",
  });

  expect(root.querySelector("img")).toBeNull();
  expect(placeholder(root)).not.toBeNull();
  expect(pill(root)).toBeNull();
});

it("shows a fresh card's image at full strength with no pill (fails on a current image dimmed, or a pill on a card that is up to date)", async () => {
  const root = await mountThumbnail({
    name: "demo",
    scheme: "light",
    capturedAt: CAPTURED_AT,
    state: "fresh",
  });

  const image = root.querySelector("[data-dms-mockup-thumbnail-image]");
  expect(image?.parentElement?.classList.contains("opacity-55")).toBe(false);
  expect(pill(root)).toBeNull();
});

it("words the pill from the card_updating key of the dashboard's locale files (fails on a key the English locale lacks)", () => {
  expect(ui.dms.mockup.card_updating).toBe("Updating");
});
