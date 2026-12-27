// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import type { MockupAnnotation } from "../layers/dms-ui/app/entries/utils/mockupAnnotations";
import { defined } from "./helpers/defined";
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
      paths: { "block-0": "/pages/0/tree/0" },
    }),
  ],
});
const LAYOUT = [
  { path: "block-0", rect: { x: 0, y: 40, width: 400, height: 100 } },
];
const TIGHT = annotation({ id: "a1", text: "Too tight" });

let runtime: MockupRuntime;
let viewer: MountedViewer;

afterEach(() => {
  viewer.unmount();
  vi.unstubAllGlobals();
});

async function mount(notes: MockupAnnotation[]): Promise<void> {
  runtime = stubMockupRuntime({ notes });
  viewer = await mountViewer();
  await viewer.publish("state", STATE);
  await viewer.say({ type: "ready" });
  await viewer.say({ type: "resize", height: 600 });
  await viewer.say({ type: "layout", blocks: LAYOUT });
}

const find = (selector: string) =>
  viewer.host.querySelector<HTMLElement>(selector);
const field = (card: string) =>
  viewer.host.querySelector<HTMLTextAreaElement>(
    `[data-dms-mockup-pin-card="${card}"] textarea`,
  );
const pointer = (type: string, x: number, y: number) =>
  new MouseEvent(type, { clientX: x, clientY: y, bubbles: true });

async function type(card: string, text: string): Promise<void> {
  const input = defined(field(card));
  input.value = text;
  input.dispatchEvent(new Event("input"));
  await flush();
}

async function click(selector: string): Promise<void> {
  defined(find(selector)).click();
  await flush();
}

async function clickPin(id: string): Promise<void> {
  find(`[data-dms-mockup-pin="${id}"]`)?.dispatchEvent(
    pointer("pointerdown", 5, 5),
  );
  window.dispatchEvent(pointer("pointerup", 5, 5));
  await flush();
}

/** Holds the answer to the first request of `method` until the function it returns is called. */
function hold(method: string, answer: MockupAnnotation): () => Promise<void> {
  let release = (): void => undefined;
  const gate = new Promise<void>((resolve) => (release = resolve));
  let isHeld = false;
  runtime.intercept((_url, init) => {
    if (init?.method !== method || isHeld) return undefined;
    isHeld = true;
    return gate.then(() => answer);
  });
  return async () => {
    release();
    for (let step = 0; step < 3; step += 1) await flush();
  };
}

describe("an open comment", () => {
  it("keeps what is typed after Save was pressed (fails when the saved text replaces the field)", async () => {
    await mount([TIGHT]);
    const release = hold("PATCH", { ...TIGHT, text: "Much too tight" });
    await clickPin("a1");
    await type("a1", "Much too tight");
    await click('[data-dms-mockup-pin-card="a1"] [data-dms-mockup-pin-save]');
    await type("a1", "Much too tight on mobile");
    await release();
    expect(field("a1")?.value).toBe("Much too tight on mobile");
  });

  it("follows another viewer's edit until it is typed in (fails when the field never follows, or always does)", async () => {
    await mount([TIGHT]);
    await clickPin("a1");
    await viewer.publish("annotations", {
      annotations: [{ ...TIGHT, text: "Too tight!" }],
    });
    expect(field("a1")?.value).toBe("Too tight!");
    await type("a1", "A long remark");
    await viewer.publish("annotations", {
      annotations: [{ ...TIGHT, text: "Too tight?" }],
    });
    expect(field("a1")?.value).toBe("A long remark");
  });
});
