import type { PreviewRect } from "./blockPreviewMessages";
import type { MockupFlow, MockupFlowStep } from "./mockupFlows";
import {
  framesBounds,
  OVERVIEW_FRAME_WIDTH,
  OVERVIEW_MIN_HEIGHT,
} from "./mockupOverview";

/** The most a step's texts grow past their size on the screen, as the canvas zooms out: further out, they shrink with it. */
const FLOW_TEXT_MAX_SCALE = 4;

/** How much a step's texts are scaled at `zoom` to keep their size on the screen, up to {@link FLOW_TEXT_MAX_SCALE}. */
export function flowTextScale(zoom: number): number {
  return Math.min(1 / zoom, FLOW_TEXT_MAX_SCALE);
}

/** The characters a line of a step's text holds at least, at its largest scale. */
const LINE_CHARACTERS = 34;
/** The height of a line of a step's text, in canvas pixels, at its largest scale. */
const LINE_HEIGHT = 24 * FLOW_TEXT_MAX_SCALE;
/** The room under a frame for its page's title and state, in canvas pixels. */
const FOOT_ROOM = 2 * 20 * FLOW_TEXT_MAX_SCALE + 40;
/** The space between two steps of a row, which their arrow crosses. */
const STEP_GAP = 360;
/** How far a branch's row starts right of the step it leaves from. */
const BRANCH_INDENT = 240;
/** How far below a frame's top its arrows run. */
const ARROW_LEVEL = 120;
/** The room between an arrow's end and the frame it reaches, which its head fills. */
const ARROW_ROOM = 24;

/** A step on the canvas: where its frame sits, and its number on the main row or the branch it opens. */
export interface FlowFrame {
  /** `s<n>` for a main step, `b<branch>-<n>` for a step of a branch. */
  id: string;
  rect: PreviewRect;
  step: MockupFlowStep;
  /** Its number, counted from 1, on the main row. */
  number?: number;
  /** What opens the branch, on the first step of a branch. */
  when?: string;
  /** The height of the room above the frame its texts take. */
  head: number;
}

/** An arrow between two steps, or from a step down to the branch it opens. */
export interface FlowArrow {
  id: string;
  points: { x: number; y: number }[];
  isBranch: boolean;
}

/** One flow laid out: its frames, and the arrows between them. */
export interface FlowLayout {
  frames: FlowFrame[];
  arrows: FlowArrow[];
}

/** The lines a text takes at its largest scale, at least one. */
function linesOf(text: string): number {
  return Math.max(1, Math.ceil(text.length / LINE_CHARACTERS));
}

/** The room above the frames of a row: the most lines one of its steps' texts takes, its branch's `If` line included. */
function headOf(steps: readonly MockupFlowStep[], when?: string): number {
  const lines = Math.max(...steps.map((step) => linesOf(step.text)));
  return (lines + (when === undefined ? 0 : linesOf(when))) * LINE_HEIGHT + 40;
}

/** The frames of one row of steps, left to right from `x`, their tops at `y`. */
function rowOf(
  steps: readonly MockupFlowStep[],
  ids: (index: number) => Pick<FlowFrame, "id" | "number" | "when">,
  at: { x: number; y: number; head: number },
  heightOf: (step: MockupFlowStep) => number,
): FlowFrame[] {
  return steps.map((step, index) => ({
    ...ids(index),
    step,
    head: at.head,
    rect: {
      x: at.x + index * (OVERVIEW_FRAME_WIDTH + STEP_GAP),
      y: at.y,
      width: OVERVIEW_FRAME_WIDTH,
      height: Math.max(heightOf(step), OVERVIEW_MIN_HEIGHT),
    },
  }));
}

function arrowsOfRow(row: readonly FlowFrame[], isBranch: boolean) {
  return row.slice(1).map((to, index): FlowArrow => {
    const from = row[index];
    const y = to.rect.y + ARROW_LEVEL;
    const start = from ? from.rect.x + from.rect.width + ARROW_ROOM : 0;
    return {
      id: `${from?.id ?? ""}>${to.id}`,
      points: [
        { x: start, y },
        { x: to.rect.x - ARROW_ROOM, y },
      ],
      isBranch,
    };
  });
}

/**
 * `flow` laid out on the canvas: its main steps side by side on the first
 * row, numbered from 1, and each branch on a row of its own below, starting
 * under the step it leaves from, with an arrow down from that step. Each
 * frame is a page's width, as tall as `heightOf` says, and the room above
 * each row fits the longest text of its steps.
 */
export function layoutFlow(
  flow: MockupFlow,
  heightOf: (step: MockupFlowStep) => number,
): FlowLayout {
  const mainHead = headOf(flow.steps);
  const main = rowOf(
    flow.steps,
    (index) => ({ id: `s${index}`, number: index + 1 }),
    { x: 0, y: 0, head: mainHead },
    heightOf,
  );
  const frames = [...main];
  const arrows = arrowsOfRow(main, false);
  let bottom = Math.max(...main.map(({ rect }) => rect.y + rect.height));
  (flow.branches ?? []).forEach((branch, at) => {
    const from = main[Math.min(branch.after, main.length) - 1];
    if (!from) return;
    const head = headOf(branch.steps, branch.when);
    const y = bottom + FOOT_ROOM + head;
    const row = rowOf(
      branch.steps,
      (index) => ({
        id: `b${at}-${index}`,
        ...(index === 0 && { when: branch.when }),
      }),
      { x: from.rect.x + BRANCH_INDENT, y, head },
      heightOf,
    );
    const [first] = row;
    if (first) {
      const x = from.rect.x + BRANCH_INDENT / 2;
      arrows.push({
        id: `${from.id}>${first.id}`,
        points: [
          { x, y: from.rect.y + from.rect.height + FOOT_ROOM },
          { x, y: first.rect.y + ARROW_LEVEL },
          { x: first.rect.x - ARROW_ROOM, y: first.rect.y + ARROW_LEVEL },
        ],
        isBranch: true,
      });
    }
    arrows.push(...arrowsOfRow(row, true));
    frames.push(...row);
    bottom = Math.max(...row.map(({ rect }) => rect.y + rect.height));
  });
  return { frames, arrows };
}

/** The frames' box with the texts above them, which a fit shows whole. */
export function flowBounds(
  frames: readonly FlowFrame[],
): PreviewRect | undefined {
  const bounds = framesBounds(frames);
  if (!bounds) return undefined;
  const top = Math.min(...frames.map(({ rect, head }) => rect.y - head));
  return { ...bounds, y: top, height: bounds.y + bounds.height - top };
}

/** The SVG path through `points`. */
export function flowArrowPath(points: readonly { x: number; y: number }[]) {
  return points
    .map(({ x, y }, index) => `${index === 0 ? "M" : "L"}${x} ${y}`)
    .join(" ");
}
