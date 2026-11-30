// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { MockupAnnotation } from "../layers/dms-ui/app/entries/utils/mockupAnnotations";
import {
  annotation,
  flush,
  mockupPage,
  mockupState,
  mountViewer,
  stubMockupRuntime,
  type MockupRuntime,
  type MountedViewer,
} from "./helpers/mockup-runtime";

const ANNOTATIONS_URL = "/api/mockup/demo/annotations";
const FRAME_HEIGHT = 600;
const STATE = mockupState({
  pages: [
    mockupPage({
      paths: {
        "block-0": "/pages/0/tree/0",
        "block-1": "/pages/0/tree/1",
      },
    }),
  ],
});
const LAYOUT = [
  { path: "block-0", rect: { x: 0, y: 40, width: 400, height: 100 } },
  { path: "block-1", rect: { x: 0, y: 200, width: 400, height: 100 } },
];

let runtime: MockupRuntime;
let viewer: MountedViewer;

async function mount(notes: MockupAnnotation[] = []): Promise<void> {
  runtime = stubMockupRuntime({ notes });
  viewer = await mountViewer();
  await viewer.publish("state", STATE);
  await viewer.say({ type: "ready" });
  await viewer.say({ type: "resize", height: FRAME_HEIGHT });
  await viewer.say({ type: "layout", blocks: LAYOUT });
}

afterEach(() => {
  viewer.unmount();
  vi.unstubAllGlobals();
});

const find = (selector: string) =>
  viewer.host.querySelector<HTMLElement>(selector);
const writes = () =>
  runtime.authFetch.mock.calls.filter(([, init]) => init?.method);

async function click(selector: string): Promise<void> {
  find(selector)?.click();
  await flush();
}

function press(key: string): Promise<void> {
  window.dispatchEvent(
    new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }),
  );
  return flush();
}

async function clickPage(x: number, y: number): Promise<void> {
  find("[data-dms-mockup-pin-capture]")?.dispatchEvent(
    new MouseEvent("click", { clientX: x, clientY: y, bubbles: true }),
  );
  await flush();
}

const isPreviewing = () =>
  find("[data-dms-mockup-preview-toggle]")?.getAttribute("aria-pressed") ===
  "true";

describe("comments in Preview", () => {
  beforeEach(() => mount([annotation({ id: "a1" })]));

  it("keeps the Comment button enabled in Preview, arms the tool with it, and Escape disarms it before it leaves Preview (fails when Preview disables the button or drops the armed tool)", async () => {
    await click("[data-dms-mockup-preview-toggle]");
    expect(isPreviewing()).toBe(true);
    expect(find("[data-dms-mockup-comment]")?.hasAttribute("disabled")).toBe(
      false,
    );

    await click("[data-dms-mockup-comment]");
    expect(find("[data-dms-mockup-pin-capture]")).not.toBeNull();

    await press("Escape");
    expect(find("[data-dms-mockup-pin-capture]")).toBeNull();
    expect(isPreviewing()).toBe(true);

    await press("c");
    expect(find("[data-dms-mockup-pin-capture]")).not.toBeNull();
    await press("Escape");
    await press("Escape");
    expect(isPreviewing()).toBe(false);
  });

  it("keeps the tool armed when Preview turns on (fails when entering Preview disarms the Comment tool)", async () => {
    await press("c");
    await click("[data-dms-mockup-preview-toggle]");

    expect(isPreviewing()).toBe(true);
    expect(find("[data-dms-mockup-pin-capture]")).not.toBeNull();
  });

  it("shows the pins of the page, a block's at the layout reported before Preview, and takes no click while the tool is not armed (fails when Preview hides the pins or its capture layer covers the page)", async () => {
    await click("[data-dms-mockup-preview-toggle]");

    const pin = find('[data-dms-mockup-pin="a1"]');
    expect([pin?.style.left, pin?.style.top]).toEqual(["200px", "90px"]);
    expect(find("[data-dms-mockup-pin-capture]")).toBeNull();
  });

  it("drops a pin on the page point, not on a block of the layout the preview stopped reporting, and stores it through the same annotations route (fails when the drop anchors on a stale block or is not saved)", async () => {
    await click("[data-dms-mockup-preview-toggle]");
    await press("c");
    await clickPage(250, 60);
    const field = viewer.host.querySelector<HTMLTextAreaElement>(
      '[data-dms-mockup-pin-card="draft"] textarea',
    );
    if (!field) throw new Error("No card is open for the new pin");
    field.value = "Tighten this";
    field.dispatchEvent(new Event("input"));
    await flush();
    await click(
      '[data-dms-mockup-pin-card="draft"] [data-dms-mockup-pin-save]',
    );

    expect(writes()).toEqual([
      [
        ANNOTATIONS_URL,
        {
          method: "POST",
          body: {
            page: "orders",
            offset: { x: 250 / 1280, y: 60 / FRAME_HEIGHT },
            text: "Tighten this",
          },
        },
      ],
    ]);
  });

  it("still clears the block selection and hides its edit overlay in Preview (fails when Preview keeps a block selected)", async () => {
    await viewer.say({ type: "select", path: "block-0" });
    expect(find("[data-dms-mockup-selection]")).not.toBeNull();

    await click("[data-dms-mockup-preview-toggle]");

    expect(find("[data-dms-mockup-selection]")).toBeNull();
  });
});
