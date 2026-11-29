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

const { default: MockupThumbnail } =
  await import("../layers/dms-ui/app/entries/mockups/MockupThumbnail");

const CAPTURED_AT = "2026-11-13T10:00:00.000Z";

let app: App | undefined;
let host: HTMLElement;

beforeEach(() => {
  vi.stubGlobal("useDmsRuntimeConfig", () => ({
    public: { dms: { baseURL: "http://backend/" } },
  }));
});

afterEach(() => {
  app?.unmount();
  host.remove();
  app = undefined;
  vi.unstubAllGlobals();
});

async function mountThumbnail(props: {
  name: string;
  capturedAt?: string;
}): Promise<HTMLElement> {
  host = document.createElement("div");
  document.body.append(host);
  app = createApp(
    defineComponent({ setup: () => () => h(MockupThumbnail, props) }),
  );
  app.component("UIcon", defineComponent({ setup: () => () => h("span") }));
  app.mount(host);
  await nextTick();
  return host;
}

it("shows the stored image at its versioned URL on the API and loads no page (fails on a live frame, an image URL without the capture time, which a browser keeps after a refresh, or one not on the API's own origin, where the session cookie does not reach)", async () => {
  const root = await mountThumbnail({
    name: "bike rental",
    capturedAt: CAPTURED_AT,
  });

  const image = root.querySelector("img");
  expect(image?.getAttribute("src")).toBe(
    `http://backend/api/mockup/bike%20rental/capture?v=${encodeURIComponent(CAPTURED_AT)}`,
  );
  expect(image?.getAttribute("alt")).toBe("");
  expect(root.querySelector("iframe")).toBeNull();
  expect(
    root.querySelector("[data-dms-mockup-thumbnail-placeholder]"),
  ).toBeNull();
});

it("leaves a placeholder and no request when the mockup has no stored image (fails on an image of a mockup that has none, which the API answers 404)", async () => {
  const root = await mountThumbnail({ name: "demo" });

  expect(root.querySelector("img")).toBeNull();
  expect(root.querySelector("iframe")).toBeNull();
  expect(
    root.querySelector("[data-dms-mockup-thumbnail-placeholder]"),
  ).not.toBeNull();
});

it("falls back to the placeholder when the image cannot be loaded, and shows the next version again (fails on a broken image left on the card, or a failure remembered for the mockup instead of the version)", async () => {
  const props = reactive({ name: "demo", capturedAt: CAPTURED_AT });
  const root = await mountThumbnail(props);

  root.querySelector("img")?.dispatchEvent(new Event("error"));
  await nextTick();

  expect(root.querySelector("img")).toBeNull();
  expect(
    root.querySelector("[data-dms-mockup-thumbnail-placeholder]"),
  ).not.toBeNull();

  const next = "2026-11-14T10:00:00.000Z";
  props.capturedAt = next;
  await nextTick();
  expect(root.querySelector("img")?.getAttribute("src")).toContain(
    encodeURIComponent(next),
  );
});
