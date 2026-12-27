// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { MockupAnnotation } from "../layers/dms-ui/app/entries/utils/mockupAnnotations";
import { clearMockupCaptures } from "../layers/dms-ui/app/entries/utils/mockupCaptures";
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

const STATE = mockupState({
  pages: [
    mockupPage({
      paths: { "block-0": "/pages/0/tree/0", "block-1": "/pages/0/tree/1" },
    }),
  ],
});
const LAYOUT = [
  { path: "block-0", rect: { x: 0, y: 40, width: 400, height: 100 } },
  { path: "block-1", rect: { x: 0, y: 200, width: 400, height: 100 } },
];

let runtime: MockupRuntime;
let viewer: MountedViewer;

beforeEach(async () => {
  runtime = stubMockupRuntime({
    notes: [
      annotation({ id: "a1" }),
      annotation({ id: "a2", path: "/pages/0/tree/1" }),
    ],
  });
  viewer = await mountViewer();
  await viewer.publish("state", STATE);
  await viewer.say({ type: "ready" });
  await viewer.say({ type: "resize", height: 600 });
  await viewer.say({ type: "layout", blocks: LAYOUT });
});

afterEach(() => {
  viewer.unmount();
  clearMockupCaptures("demo");
  vi.unstubAllGlobals();
});

const find = (selector: string) =>
  viewer.host.querySelector<HTMLElement>(selector);
const writes = () =>
  runtime.authFetch.mock.calls.filter(([, init]) => init?.method);

/** Holds the answer of every request sent with `method` from now on, oldest first. */
function hold(method: string) {
  const answers: ((note: MockupAnnotation) => void)[] = [];
  runtime.intercept((_url, init) =>
    init?.method === method
      ? new Promise((resolve) => answers.push(resolve))
      : undefined,
  );
  return async (index: number, note: MockupAnnotation): Promise<void> => {
    const answer = answers[index];
    if (!answer) throw new Error(`no ${method} request ${index}`);
    answer(note);
    await flush();
    await flush();
  };
}

/** A pointer event at a point of the screen; the frame is drawn unscaled at the screen's origin. */
function pointer(type: string, x: number, y: number): MouseEvent {
  return new MouseEvent(type, { clientX: x, clientY: y, bubbles: true });
}

async function click(selector: string): Promise<void> {
  find(selector)?.click();
  await flush();
}

const DRAFT = '[data-dms-mockup-pin-card="draft"]';
const SAVE = `${DRAFT} [data-dms-mockup-pin-save]`;

describe("saving a new comment", () => {
  const field = () =>
    viewer.host.querySelector<HTMLTextAreaElement>(`${DRAFT} textarea`);

  async function write(text: string, y: number): Promise<void> {
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "c" }));
    await flush();
    find("[data-dms-mockup-pin-capture]")?.dispatchEvent(
      pointer("click", 10, y),
    );
    await flush();
    const area = field();
    if (!area) throw new Error("no draft is open");
    area.value = text;
    area.dispatchEvent(new Event("input"));
    await flush();
  }

  it("sends it once when Comment is pressed twice before the answer (fails when the second press posts the comment again)", async () => {
    await write("Make it bolder", 60);
    find(SAVE)?.click();
    find(SAVE)?.click();
    await flush();

    expect(writes()).toHaveLength(1);
  });

  it("keeps the comment being written when an earlier one is saved (fails when any answer closes the open draft)", async () => {
    const answer = hold("POST");
    await write("First", 60);
    await click(SAVE);
    await click(`${DRAFT} [data-dms-mockup-pin-close]`);
    await write("Second", 220);

    await answer(0, annotation({ id: "new", text: "First" }));
    expect(field()?.value).toBe("Second");
  });
});

describe("a pin's card while its request fails or waits", () => {
  const STATUS = "[data-dms-mockup-pin-status]";
  const card = (id: string) => `[data-dms-mockup-pin-card="${id}"]`;

  async function open(id: string): Promise<void> {
    find(`[data-dms-mockup-pin="${id}"]`)?.dispatchEvent(
      pointer("pointerdown", 5, 5),
    );
    window.dispatchEvent(pointer("pointerup", 5, 5));
    await flush();
  }

  it.each([
    ["resolve", STATUS],
    ["delete", "[data-dms-mockup-pin-delete]"],
  ])(
    "stays open when the %s fails (fails when the card closes on a note that did not change)",
    async (_action, button) => {
      runtime.intercept((_url, init) =>
        init?.method ? Promise.reject(new Error("offline")) : undefined,
      );
      await open("a1");
      await click(`${card("a1")} ${button}`);
      await flush();

      expect(writes()).toHaveLength(1);
      expect(find(card("a1"))).not.toBeNull();
    },
  );

  it("stays open when the resolve of another note answers (fails when a resolve closes whichever card is open)", async () => {
    const answer = hold("PATCH");
    await open("a1");
    await click(`${card("a1")} ${STATUS}`);
    await open("a2");
    await answer(0, annotation({ id: "a1", status: "resolved" }));

    expect(find('[data-dms-mockup-pin="a1"]')).toBeNull();
    expect(find(card("a2"))).not.toBeNull();
  });
});

describe("dragging a pin again before its last move answers", () => {
  const pin = () => find('[data-dms-mockup-pin="a1"]');

  async function drag(x: number, y: number): Promise<void> {
    pin()?.dispatchEvent(pointer("pointerdown", 1, 1));
    window.dispatchEvent(pointer("pointermove", x, y));
    await flush();
    window.dispatchEvent(pointer("pointerup", x, y));
    await flush();
  }

  it("keeps it where it was dropped last (fails when the first answer puts the pin back at the first drop)", async () => {
    const answer = hold("PATCH");
    await drag(100, 90);
    await drag(300, 115);
    await answer(0, annotation({ id: "a1", offset: { x: 0.25, y: 0.5 } }));

    expect(writes()).toHaveLength(2);
    expect(pin()?.style.left).toBe("300px");
  });
});
