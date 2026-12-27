// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { MockupAnnotation } from "../layers/dms-ui/app/entries/utils/mockupAnnotations";
import {
  annotation,
  flush,
  mockupPage,
  mockupState,
  mountViewer,
  rendered,
  stubMockupRuntime,
  type MockupRuntime,
  type MountedViewer,
} from "./helpers/mockup-runtime";

const REVENUE = { type: "KpiCard", options: { title: "Revenue" } };
const SHOP = mockupState({ pages: [mockupPage({ tree: [REVENUE] })] });

let viewer: MountedViewer | undefined;
let runtime: MockupRuntime;

beforeEach(() => {
  runtime = stubMockupRuntime();
});

afterEach(() => {
  viewer?.unmount();
  viewer = undefined;
  vi.unstubAllGlobals();
});

const reconnecting = () =>
  viewer?.host.querySelector("[data-dms-mockup-reconnecting]") ?? null;

describe("the canvas while the mockup stream is down", () => {
  it("covers the preview with a reconnecting state when the stream drops, and draws the page again when it comes back (fails when the canvas shows no reconnecting state, or keeps it after the stream reopens)", async () => {
    viewer = await mountViewer();
    const { stream, publish, say, posted } = viewer;
    stream.emit("open", {});
    await publish("state", SHOP);
    await say({ type: "ready" });
    expect(reconnecting()).toBeNull();

    stream.emit("error", {});
    await flush();
    expect(reconnecting()?.getAttribute("role")).toBe("status");
    expect(reconnecting()?.textContent).toContain("dms.mockup.disconnected");

    const drawn = rendered(posted).length;
    stream.emit("open", {});
    await publish("state", mockupState({ ...SHOP, revision: 2 }));
    expect(reconnecting()).toBeNull();
    expect(rendered(posted).slice(drawn).at(-1)?.tree).toEqual([REVENUE]);
  });

  it("shows no reconnecting state before the stream sent a first state (fails when the waiting canvas is covered too)", async () => {
    viewer = await mountViewer();
    viewer.stream.emit("error", {});
    await flush();

    expect(reconnecting()).toBeNull();
  });
});

describe("the comments once the mockup stream is back", () => {
  const LAYOUT = [
    { path: "block-0", rect: { x: 0, y: 0, width: 400, height: 160 } },
  ];
  const note = (id: string) => annotation({ id });
  const pins = () =>
    [...(viewer?.host.querySelectorAll("[data-dms-mockup-pin]") ?? [])].map(
      (pin) => pin.getAttribute("data-dms-mockup-pin"),
    );

  function answerNotes(answer: Promise<{ annotations: MockupAnnotation[] }>) {
    runtime.intercept((url, init) =>
      url.endsWith("/annotations") && !init?.method ? answer : undefined,
    );
  }

  async function open(): Promise<MountedViewer> {
    const mounted = await mountViewer();
    viewer = mounted;
    await mounted.publish("state", SHOP);
    await mounted.say({ type: "ready" });
    await mounted.say({ type: "resize", height: 600 });
    await mounted.say({ type: "layout", blocks: LAYOUT });
    return mounted;
  }

  it("shows those left while it was down (fails when the comments are read at open alone)", async () => {
    const { stream } = await open();
    stream.emit("error", {});
    answerNotes(Promise.resolve({ annotations: [note("while-away")] }));
    stream.emit("open", {});

    await vi.waitFor(() => expect(pins()).toEqual(["while-away"]));
  });

  it("keeps those the stream sent while they were read again (fails when the older read lands over them)", async () => {
    const { stream, publish } = await open();
    let answer: (read: { annotations: MockupAnnotation[] }) => void = () =>
      undefined;
    answerNotes(new Promise((resolve) => (answer = resolve)));
    stream.emit("open", {});
    await publish("annotations", { annotations: [note("sent")] });
    answer({ annotations: [note("read")] });
    await new Promise((resolve) => setTimeout(resolve));

    expect(pins()).toEqual(["sent"]);
  });
});
