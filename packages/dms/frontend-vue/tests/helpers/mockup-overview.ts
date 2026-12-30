import { vi } from "vitest";
import { isString } from "../../layers/dms-core/app/utils/type-check";
import {
  parsePreviewMessage,
  PREVIEW_CHANNEL,
  type PreviewBlockRect,
  type PreviewInboundMessage,
  type PreviewOutboundMessage,
  type PreviewRect,
} from "../../layers/dms-ui/app/entries/utils/blockPreview";
import type {
  MockupPageState,
  MockupState,
} from "../../layers/dms-ui/app/entries/utils/mockup";
import { captureKey } from "../../layers/dms-ui/app/entries/utils/mockupCaptures";
import type { MockupAnnotation } from "../../layers/dms-ui/app/entries/utils/mockupAnnotations";
import { readCamera } from "./canvas-input";
import { defined } from "./defined";
import { resizeAll, stubObservers } from "./fake-observers";
import { fakeFingerprint } from "./mockup-design-fingerprint";
import type { FakePageCapturesOptions } from "./mockup-page-captures-backend";
import { FakeMockupFeed } from "./mockup-feed-backend";
import {
  flush,
  mockupPage,
  mockupState,
  mountViewer,
  stubMockupRuntime,
  VIEWER_LOCALE,
  type MockupRuntime,
  type MountedViewer,
} from "./mockup-runtime";

/** The size the browser reports for the overview's viewport. */
export const VIEWPORT = { width: 1200, height: 800 };

/** One-block layout reported by overview capture previews in tests. */
export const LAYOUT: PreviewBlockRect[] = [
  { path: "block-0", rect: { x: 0, y: 100, width: 400, height: 200 } },
];

type WithoutChannel<Message> = Message extends unknown
  ? Omit<Message, "channel">
  : never;

/** `count` pages, each one KPI card titled after it, with ids `p1`, `p2`… or another prefix. */
export function overviewPages(count: number, prefix = "p") {
  return Array.from({ length: count }, (_, index) =>
    mockupPage({
      id: `${prefix}${index + 1}`,
      title: `Page ${index + 1}`,
      tree: [{ type: "KpiCard", options: { title: `KPI ${index + 1}` } }],
      paths: { "block-0": `/pages/${index}/tree/0` },
    }),
  );
}

/**
 * Mounts the viewer on a mockup of `count` pages, motion reduced so the camera
 * jumps where it is sent, on the URL `query`: by default its page `p1` open.
 */
export async function mountOverviewViewer(
  count: number,
  notes: MockupAnnotation[] = [],
  query: Record<string, string> = { page: "p1" },
  pages: MockupPageState[] = overviewPages(count),
  captures?: FakePageCapturesOptions,
): Promise<{ viewer: MountedViewer; runtime: MockupRuntime }> {
  const runtime = stubMockupRuntime({ notes, query, captures });
  stubObservers();
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: query.includes("reduce"),
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
  const viewer = await mountViewer();
  await viewer.publish("state", mockupState({ pages }));
  await viewer.say({ type: "ready" });
  return { viewer, runtime };
}

/**
 * Unmounts `viewer` and mounts a new one on the URL and the runtime it left,
 * as the dashboard rebuilds the page on a step of the browser's history: on
 * `count` pages, or on `state`.
 */
export async function remountOverviewViewer(
  viewer: MountedViewer,
  count: number,
  state: MockupState = mockupState({ pages: overviewPages(count) }),
): Promise<MountedViewer> {
  viewer.unmount();
  stubObservers();
  FakeMockupFeed.instances = [];
  const next = await mountViewer();
  await next.publish("state", state);
  await next.say({ type: "ready" });
  return next;
}

function pointer(
  type: string,
  at: { x: number; y: number },
  init: MouseEventInit = {},
): MouseEvent {
  return new MouseEvent(type, {
    clientX: at.x,
    clientY: at.y,
    bubbles: true,
    cancelable: true,
    ...init,
  });
}

type Find = (selector: string) => HTMLElement | null;
type FindAll = (selector: string) => HTMLElement[];

/** What a live frame's preview was posted, and the `capture` requests of it that were answered. */
interface Posted {
  messages: PreviewInboundMessage[];
  /** The lists that follow what is posted from the moment they were added. */
  sinks: PreviewInboundMessage[][];
  answered: Set<number>;
}

/** The selector of the element that holds the live frame of `page`: the Overview's slot, unless told another. */
type SlotSelector = (page: string) => string;

const overviewSlot: SlotSelector = (page) =>
  `[data-dms-mockup-overview-slot="${page}"]`;

/** The live frames of the overview, and what their previews say and are told. */
export function liveFrames(
  find: Find,
  findAll: FindAll,
  slotOf: SlotSelector = overviewSlot,
) {
  const live = (page: string) => find(slotOf(page));
  const windowOf = (page: string): Window => {
    const target = live(page)?.querySelector("iframe")?.contentWindow;
    if (!target) throw new Error(`${page} is not drawn live`);
    return target;
  };
  const posted = new Map<Window, Posted>();
  const postedTo = (target: Window): Posted => {
    const known = posted.get(target);
    if (known) return known;
    const made: Posted = { messages: [], sinks: [], answered: new Set() };
    posted.set(target, made);
    vi.spyOn(target, "postMessage").mockImplementation((message) => {
      const parsed = parsePreviewMessage(structuredClone(message));
      if (!parsed) return;
      made.messages.push(parsed);
      for (const sink of made.sinks) sink.push(parsed);
    });
    return made;
  };
  const say = (
    source: Window,
    message: WithoutChannel<PreviewOutboundMessage>,
  ) =>
    window.dispatchEvent(
      new MessageEvent("message", {
        data: { channel: PREVIEW_CHANNEL, ...message },
        source,
      }),
    );

  return {
    live,
    /** What the frame of `target` is posted from the moment it is first asked: recorded as a browser clones it, once per window. */
    postedTo,
    /** Has every live frame's preview say it is ready, as each boots, until no new one appears. */
    bootLive: async (): Promise<void> => {
      const told = new Set<Window>();
      for (;;) {
        const fresh = findAll("[data-dms-mockup-overview-preview]").flatMap(
          (iframe) =>
            iframe instanceof HTMLIFrameElement &&
            iframe.contentWindow &&
            !told.has(iframe.contentWindow)
              ? [iframe.contentWindow]
              : [],
        );
        if (!fresh.length) return;
        for (const source of fresh) {
          told.add(source);
          postedTo(source);
          say(source, { type: "ready" });
        }
        await flush();
      }
    },
    /** What the live frame of `page` posts its preview from now on. */
    spyOn: (page: string): PreviewInboundMessage[] => {
      const sink: PreviewInboundMessage[] = [];
      postedTo(windowOf(page)).sinks.push(sink);
      return sink;
    },
    /**
     * Answers the `capture` request the live frame of `page` posted last and
     * had no answer, as its preview does: with `image`, or with why there is
     * none when given a string. False when it asked for none.
     */
    answerCapture: async (
      page: string,
      result: Blob | string,
    ): Promise<boolean> => {
      const target = windowOf(page);
      const { messages, answered } = postedTo(target);
      const asked = messages.findLast(
        (message) => message.type === "capture" && !answered.has(message.id),
      );
      if (asked?.type !== "capture") return false;
      answered.add(asked.id);
      say(
        target,
        isString(result)
          ? { type: "capture", id: asked.id, error: result }
          : { type: "capture", id: asked.id, image: result },
      );
      await flush();
      return true;
    },
    /**
     * Has the live frame of `page` say its page is drawn and final, as its
     * preview does once the last render it was handed has settled: its blocks
     * laid out, in the box of its `content` when given, then `drawn`, both
     * naming that render.
     */
    drawFrom: async (
      page: string,
      blocks: PreviewBlockRect[],
      content?: PreviewRect,
    ): Promise<void> => {
      const target = windowOf(page);
      const rendered = postedTo(target).messages.findLast(
        (posted) => posted.type === "render",
      );
      const renderId = rendered?.renderId;
      say(target, { type: "layout", blocks, content, renderId });
      if (rendered?.scope !== undefined) {
        say(target, {
          type: "drawn",
          scope: rendered.scope,
          renderId: rendered.renderId,
        });
      }
      await flush();
    },
    /**
     * Has the live frame of `page` say something, as its own window. A
     * `layout` that names no render names the last one the frame was handed,
     * as its preview does.
     */
    sayFrom: async (
      page: string,
      message: WithoutChannel<PreviewOutboundMessage>,
    ): Promise<void> => {
      const target = windowOf(page);
      if (message.type === "layout" && message.renderId === undefined) {
        const rendered = postedTo(target).messages.findLast(
          (posted) => posted.type === "render",
        );
        say(target, { ...message, renderId: rendered?.renderId });
      } else say(target, message);
      await flush();
    },
  };
}

/** Where the canvas looks from and where each frame is on the screen, as their styles draw them. */
function canvasGeometry(find: Find) {
  const camera = () =>
    readCamera(find("[data-dms-mockup-overview-world]")?.style.transform);

  function frameRect(id: string) {
    const style = find(`[data-dms-mockup-overview-frame="${id}"]`)?.style;
    return {
      x: Number.parseFloat(style?.left ?? "NaN"),
      y: Number.parseFloat(style?.top ?? "NaN"),
      width: Number.parseFloat(style?.width ?? "NaN"),
      height: Number.parseFloat(style?.height ?? "NaN"),
    };
  }

  function onScreen(id: string, point: { x: number; y: number }) {
    const { x, y, zoom } = camera();
    const rect = frameRect(id);
    return {
      x: x + (rect.x + point.x) * zoom,
      y: y + (rect.y + point.y) * zoom,
    };
  }

  return {
    camera,
    frameRect,
    onScreen,
    isInView: (id: string) => {
      const rect = frameRect(id);
      const topLeft = onScreen(id, { x: 0, y: 0 });
      const bottomRight = onScreen(id, { x: rect.width, y: rect.height });
      return (
        topLeft.x >= 0 &&
        topLeft.y >= 0 &&
        bottomRight.x <= VIEWPORT.width &&
        bottomRight.y <= VIEWPORT.height
      );
    },
  };
}

/** Presses a key where the focus is, Space on the window; true when the viewer held back the browser's own action. */
async function press(key: string, init: KeyboardEventInit = {}) {
  const event = new KeyboardEvent("keydown", {
    key,
    bubbles: true,
    cancelable: true,
    ...init,
  });
  (init.code === "Space"
    ? window
    : (document.activeElement ?? window)
  ).dispatchEvent(event);
  await flush();
  return event.defaultPrevented;
}

/** Drives the overview of the viewer `current` returns, and reads it back. */
export function overviewDriver(current: () => MountedViewer) {
  const find: Find = (selector) =>
    current().host.querySelector<HTMLElement>(selector);
  const findAll: FindAll = (selector) => [
    ...current().host.querySelectorAll<HTMLElement>(selector),
  ];
  const overview = () => {
    const element = find("[data-dms-mockup-overview]");
    return element?.style.display === "none" ? null : element;
  };
  const frames = liveFrames(find, findAll);

  async function measure(): Promise<void> {
    resizeAll(VIEWPORT.width, VIEWPORT.height);
    await flush();
  }

  const livePages = () =>
    findAll("[data-dms-mockup-overview-slot]").flatMap((slot) => {
      const page = slot.getAttribute("data-dms-mockup-overview-slot");
      return page ? [page] : [];
    });

  return {
    ...frames,
    ...canvasGeometry(find),
    find,
    findAll,
    overview,
    press,
    pointer,
    /** Drags with the left button on `target`, from `from` to `to`, and lets go. */
    drag: async (
      target: HTMLElement | null,
      from: { x: number; y: number },
      to: { x: number; y: number },
    ): Promise<void> => {
      target?.dispatchEvent(pointer("pointerdown", from, { button: 0 }));
      target?.dispatchEvent(pointer("pointermove", to));
      target?.dispatchEvent(pointer("pointerup", to));
      await flush();
    },
    openOverview: async (options: { boot?: boolean } = {}): Promise<void> => {
      find('[data-dms-mockup-crumb="diagram"]')?.click();
      await flush();
      await measure();
      if (options.boot ?? true) await frames.bootLive();
    },
    /** Has the browser report the Overview's viewport size, as it does once the Overview is drawn. */
    measure,
    imageOf: (page: string) =>
      current().host.querySelector<HTMLImageElement>(
        `[data-dms-mockup-overview-frame="${page}"] [data-dms-mockup-overview-capture]`,
      ),
    livePages,
    /** Has each live frame report its page drawn and answer the capture it is asked for, round after round, until `count` rounds have run. */
    captureEveryPage: async (count: number): Promise<void> => {
      for (let round = 0; round < count; round += 1) {
        for (const page of livePages()) {
          await frames.drawFrom(page, LAYOUT);
          await frames.answerCapture(
            page,
            new Blob([`${page}-${round}`], { type: "image/webp" }),
          );
        }
        await frames.bootLive();
      }
    },
    frameIds: () =>
      findAll("[data-dms-mockup-overview-frame]").map((frame) =>
        frame.getAttribute("data-dms-mockup-overview-frame"),
      ),
    wheel: async (init: WheelEventInit): Promise<void> => {
      overview()?.dispatchEvent(
        new WheelEvent("wheel", { bubbles: true, cancelable: true, ...init }),
      );
      await flush();
    },
    click: async (selector: string): Promise<void> => {
      find(selector)?.click();
      await flush();
    },
  };
}

/** The capture key of `page` drawn with the fake design at `version`, in light. */
export function keyAt(
  page: MockupPageState | undefined,
  version: number,
): string {
  return captureKey(
    defined(page),
    VIEWER_LOCALE,
    { fingerprint: fakeFingerprint(version), variables: {} },
    "light",
  );
}
