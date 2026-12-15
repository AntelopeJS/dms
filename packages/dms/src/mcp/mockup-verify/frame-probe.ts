import { z } from "zod";
import { type Evaluates, probePage } from "../page-verify/page-probe";
import type { Frame } from "../page-verify/playwright";

const FrameObservationSchema = z.object({
  /** The data blocks that are not `ok`, by layout path. */
  states: z.array(
    z.object({ path: z.string(), type: z.string(), state: z.string() }),
  ),
  /** The notices the preview draws in place of a block, by layout path and issue key. */
  issues: z.array(z.object({ path: z.string(), key: z.string() })),
  /** The sketches the preview draws; `frameHeight` is null when it drew no frame for one. */
  sketches: z.array(
    z.object({ path: z.string(), frameHeight: z.number().nullable() }),
  ),
  /** The widest overshoot of each block, or of the page for `page`. */
  overflow: z.array(z.object({ path: z.string(), overflowPx: z.number() })),
});

/** What the preview frame shows, read from its DOM. */
export type FrameObservation = z.infer<typeof FrameObservationSchema>;

/**
 * Runs in the preview frame, after `probePage` marked each block's first
 * element with its layout path: Playwright sends its source, so it reads
 * nothing from this module. It marks the frame of each sketch with the
 * sketch's layout path, in `data-page-verify-sketch`. Reads the data state of each block, the notices
 * drawn in place of blocks, each sketch and its frame, and what sticks out:
 * a block wider inside than outside, and any element past the frame's right
 * edge that no scrolling ancestor clips.
 */
export function observeFrame(): FrameObservation {
  const MARK = "data-page-verify-path";
  const SKETCH = "data-page-verify-sketch";
  const SLACK_PX = 1;
  const MAX_ELEMENTS = 4000;
  const pathOf = (element: Element | null): string => {
    const marked = element?.closest(`[${MARK}]`)?.getAttribute(MARK);
    return marked?.split(" ").pop() ?? "";
  };
  const isScroller = (element: Element): boolean => {
    const overflow = getComputedStyle(element).overflowX;
    return overflow === "auto" || overflow === "scroll";
  };
  const isClipped = (element: Element): boolean => {
    for (
      let parent = element.parentElement;
      parent && parent !== document.body && parent !== document.documentElement;
      parent = parent.parentElement
    ) {
      if (getComputedStyle(parent).overflowX !== "visible") return true;
    }
    return false;
  };
  const states = [...document.querySelectorAll("[data-dms-block-state]")]
    .map((element) => ({
      path: element.getAttribute("data-dms-block") ?? "",
      type: element.getAttribute("data-dms-block-type") ?? "",
      state: element.getAttribute("data-dms-block-state") ?? "",
    }))
    .filter(({ state }) => state !== "ok");
  const issues = [...document.querySelectorAll("[data-dms-preview-issue]")].map(
    (element) => ({
      path: pathOf(element),
      key: element.getAttribute("data-dms-preview-issue") ?? "",
    }),
  );
  const sketches = [
    ...document.querySelectorAll("[data-dms-preview-sketch]"),
  ].map((figure) => {
    const path = pathOf(figure);
    const frame = figure.querySelector("[data-dms-preview-sketch-frame]");
    frame?.setAttribute(SKETCH, path);
    return {
      path,
      frameHeight: frame ? frame.getBoundingClientRect().height : null,
    };
  });
  const widest = new Map<string, number>();
  const note = (path: string, overflowPx: number): void => {
    if (overflowPx > (widest.get(path) ?? 0)) widest.set(path, overflowPx);
  };
  for (const element of document.querySelectorAll(`[${MARK}]`)) {
    const overflowPx = element.scrollWidth - element.clientWidth;
    if (overflowPx <= SLACK_PX || isScroller(element)) continue;
    for (const path of (element.getAttribute(MARK) ?? "").split(" ")) {
      note(path, overflowPx);
    }
  }
  const frameWidth = document.documentElement.clientWidth;
  const elements = [...document.body.querySelectorAll("*")].slice(
    0,
    MAX_ELEMENTS,
  );
  for (const element of elements) {
    const rect = element.getBoundingClientRect();
    const overflowPx = Math.ceil(rect.right - frameWidth);
    if (rect.width === 0 || rect.height === 0 || overflowPx <= SLACK_PX) {
      continue;
    }
    if (getComputedStyle(element).position === "fixed") continue;
    if (!isClipped(element)) note(pathOf(element) || "page", overflowPx);
  }
  return {
    states,
    issues,
    sketches,
    overflow: [...widest].map(([path, overflowPx]) => ({ path, overflowPx })),
  };
}

/** What the preview frame shows, and the component each of its blocks draws, by layout path. */
export interface FrameFacts extends FrameObservation {
  components: Readonly<Record<string, string>>;
}

/** Marks the blocks of the preview frame, then reads what it shows. */
export async function readFrame(frame: Evaluates): Promise<FrameFacts> {
  const probe = await probePage(frame);
  const observed = FrameObservationSchema.parse(
    await frame.evaluate(observeFrame),
  );
  return {
    ...observed,
    components: Object.fromEntries(
      probe.blocks.flatMap(({ path, componentName }) =>
        componentName === undefined ? [] : [[path, componentName]],
      ),
    ),
  };
}

/**
 * Runs in a sketch's own document: whether it draws anything a reader sees,
 * which is text, an image, an svg, a canvas, a video or an element with a
 * size.
 */
export function drawsContent(): boolean {
  const { body } = document;
  if ((body.innerText || body.textContent || "").trim() !== "") return true;
  if (body.querySelector("img, svg, canvas, video") !== null) return true;
  return [...body.querySelectorAll("*")].some((element) => {
    const rect = element.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0;
  });
}

/** Reads the layout path a sketch frame element was marked with, or null for any other iframe. */
function markedSketch(element: Element): string | null {
  return element.getAttribute("data-page-verify-sketch");
}

/**
 * The layout paths of the sketches whose frame draws nothing a reader sees.
 * A sketch is a sandboxed frame of its own, so its document is read through
 * the browser's frames, never through the preview's DOM.
 */
export async function emptySketchPaths(preview: Frame): Promise<string[]> {
  const empty: string[] = [];
  for (const child of preview.childFrames()) {
    const holder = await child.frameElement().catch(() => undefined);
    const path = await holder?.evaluate(markedSketch);
    if (path === undefined || path === null) continue;
    if (!(await child.evaluate(drawsContent).catch(() => true))) {
      empty.push(path);
    }
  }
  return empty;
}
