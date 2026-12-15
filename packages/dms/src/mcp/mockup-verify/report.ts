import { errorClassOf } from "../page-verify/redact-report";
import type { PageFacts } from "./analysis";
import type { FrameFacts } from "./frame-probe";

const MAX_CONSOLE_TEXT = 300;
const OTHER_ORIGIN = "other origin";
const HIDDEN_PATH = "/…";
const CONSOLE_WARNING = "console warning";
const INVALID_SKETCH = "invalid_sketch";
const PROBLEM_STATES = ["empty", "error", "loading", "needs_backend"] as const;
const PAGE_PATH = "page";
/** What the development Studio logs on every page of every mockup, whatever it draws: not a finding of the page. */
const VIEWER_NOISE = ["Hydration completed but contains mismatches"];

/** One contrast finding of the design system, as the Studio's Health panel lists it. */
export interface ContrastAlert {
  severity: "error" | "warning";
  role: string;
  pair: string;
  message: string;
}

export interface ConsoleEntry {
  level: "error" | "warning";
  text: string;
  count: number;
}

export interface RequestFailure {
  method: string;
  url: string;
  status?: number;
}

export interface BlockProblem {
  path: string;
  component: string;
  state: (typeof PROBLEM_STATES)[number] | "issue";
  issue?: string;
}

export interface SketchProblem {
  path: string;
  problem: "refused" | "empty";
  reason?: string;
}

export interface Overflow {
  path: string;
  overflowPx: number;
}

/** What `mockup_verify` found on one page of the mockup. */
export interface MockupPageReport {
  /** The page id. */
  page: string;
  /** One readable line per finding below. */
  failures: string[];
  console: ConsoleEntry[];
  failedRequests: RequestFailure[];
  blocks: BlockProblem[];
  sketches: SketchProblem[];
  overflow: Overflow[];
  screenshot: "attached" | `not attached: ${string}`;
}

/** What `mockup_verify` answers. */
export interface MockupVerifyReport {
  /** No page finding, no top-level failure and no contrast alert of severity error. */
  ok: boolean;
  mockup: string;
  /** What stops the run from judging the mockup whole, such as an unreadable Health panel. */
  failures: string[];
  /** The design system's contrast alerts, read once per run. */
  contrast: ContrastAlert[];
  pages: MockupPageReport[];
}

/** A message the page's console or its Studio logged. */
export interface ConsoleMessage {
  level: "error" | "warning";
  text: string;
}

/** What the browser saw of one page before it is assembled into a report. */
export interface PageObservation {
  facts: PageFacts;
  /** The Studio drew the page's preview frame in time. */
  drawn: boolean;
  console: readonly ConsoleMessage[];
  requests: readonly RequestFailure[];
  frame?: FrameFacts;
  /** The layout paths of the sketches whose frame draws nothing. */
  emptySketches: readonly string[];
}

/** How a page report is assembled. */
export interface AssembleContext {
  /** The dashboard origin, whose requests show their path only. */
  origin: string;
  /** The page draws real blocks that can show row values, with `ai.analyst: "structure"` on: its text is cut to what holds none. */
  restricted: boolean;
}

function truncated(text: string): string {
  return text.length <= MAX_CONSOLE_TEXT
    ? text
    : `${text.slice(0, MAX_CONSOLE_TEXT - 1)}…`;
}

function shownText(
  { level, text }: ConsoleMessage,
  restricted: boolean,
): string {
  if (!restricted) return truncated(text);
  return level === "error" ? errorClassOf(text) : CONSOLE_WARNING;
}

/** The console of a page, each message once per level and text with the number of times it was logged. */
function consoleEntries(
  messages: readonly ConsoleMessage[],
  restricted: boolean,
): ConsoleEntry[] {
  const entries = new Map<string, ConsoleEntry>();
  for (const message of messages) {
    if (VIEWER_NOISE.some((noise) => message.text.startsWith(noise))) continue;
    const text = shownText(message, restricted);
    const key = `${message.level}\u0000${text}`;
    const known = entries.get(key);
    if (known) known.count += 1;
    else entries.set(key, { level: message.level, text, count: 1 });
  }
  return [...entries.values()];
}

function shownUrl(raw: string, origin: string, restricted: boolean): string {
  try {
    const url = new URL(raw);
    if (url.origin !== origin) return OTHER_ORIGIN;
    return restricted ? HIDDEN_PATH : url.pathname;
  } catch {
    return OTHER_ORIGIN;
  }
}

function requestFailures(
  requests: readonly RequestFailure[],
  { origin, restricted }: AssembleContext,
): RequestFailure[] {
  const shown = new Map<string, RequestFailure>();
  for (const { method, url, status } of requests) {
    const failure: RequestFailure = {
      method,
      url: shownUrl(url, origin, restricted),
      ...(status !== undefined && { status }),
    };
    shown.set(`${method} ${failure.url} ${status ?? ""}`, failure);
  }
  return [...shown.values()];
}

function isProblemState(state: string): state is BlockProblem["state"] {
  return PROBLEM_STATES.some((known) => known === state);
}

function blockProblems(
  frame: FrameFacts | undefined,
  pointerOf: (path: string) => string,
): BlockProblem[] {
  if (frame === undefined) return [];
  const states = frame.states.flatMap(({ path, type, state }) =>
    isProblemState(state)
      ? [{ path: pointerOf(path), component: type, state }]
      : [],
  );
  const issues = frame.issues
    .filter(({ key }) => key !== INVALID_SKETCH)
    .map(({ path, key }): BlockProblem => ({
      path: pointerOf(path),
      component: frame.components[path] ?? "",
      state: "issue",
      issue: key,
    }));
  return [...states, ...issues];
}

/**
 * The sketches that are wrong: each one the compiler refused, with the issue
 * it listed, then each one the preview could not read or drew empty. A refused
 * sketch is drawn empty too, and is reported once, as refused.
 */
function sketchProblems(
  observation: PageObservation,
  pointerOf: (path: string) => string,
): SketchProblem[] {
  const problems = new Map<string, SketchProblem>();
  for (const { path, reason } of observation.facts.refusedSketches) {
    problems.set(path, { path, problem: "refused", reason });
  }
  const frame = observation.frame;
  if (frame === undefined) return [...problems.values()];
  for (const { path, key } of frame.issues) {
    if (key !== INVALID_SKETCH) continue;
    const at = pointerOf(path);
    if (!problems.has(at)) {
      problems.set(at, {
        path: at,
        problem: "refused",
        reason: "the viewer could not read the sketch's options",
      });
    }
  }
  for (const { path, frameHeight } of frame.sketches) {
    const at = pointerOf(path);
    const drawnEmpty = !frameHeight || observation.emptySketches.includes(path);
    if (drawnEmpty && !problems.has(at)) {
      problems.set(at, { path: at, problem: "empty" });
    }
  }
  return [...problems.values()];
}

/** The overshoot of each block by its spec pointer, and of the frame's own layout, which no spec node holds, as `page`. */
function overflows(
  frame: FrameFacts | undefined,
  pointers: ReadonlyMap<string, string>,
): Overflow[] {
  const widest = new Map<string, number>();
  for (const { path, overflowPx } of frame?.overflow ?? []) {
    const at = pointers.get(path) ?? PAGE_PATH;
    widest.set(at, Math.max(widest.get(at) ?? 0, overflowPx));
  }
  return [...widest].map(([path, overflowPx]) => ({ path, overflowPx }));
}

function failureLines(
  report: Omit<MockupPageReport, "failures" | "screenshot">,
  drawn: boolean,
): string[] {
  return [
    ...(drawn
      ? []
      : ["the Studio drew no preview frame for this page in time"]),
    ...report.console.map(
      ({ level, text, count }) =>
        `console ${level}${count > 1 ? ` (×${count})` : ""}: ${text}`,
    ),
    ...report.failedRequests.map(
      ({ method, url, status }) =>
        `request ${method} ${url} ${status === undefined ? "failed" : `answered ${status}`}`,
    ),
    ...report.blocks.map(({ path, component, state, issue }) =>
      state === "issue"
        ? `block ${path} (${component || "unknown"}) is drawn as a notice: ${issue}`
        : `block ${path} (${component || "unknown"}) is ${state.replace("_", " ")}`,
    ),
    ...report.sketches.map(({ path, problem, reason }) =>
      problem === "refused"
        ? `sketch ${path} is refused: ${reason}`
        : `sketch ${path} is drawn empty`,
    ),
    ...report.overflow.map(
      ({ path, overflowPx }) =>
        `${path} sticks out ${overflowPx} px past its box or the preview frame`,
    ),
  ];
}

/**
 * The report of one page, from what the browser saw of it: its findings
 * read first as `failures`. The screenshot is left to the caller, which
 * knows whether it takes one: it starts as not attached.
 */
export function assemblePage(
  observation: PageObservation,
  context: AssembleContext,
): MockupPageReport {
  const { facts } = observation;
  const nodePointer = (path: string): string => facts.paths.get(path) ?? path;
  const sketchPointer = (path: string): string =>
    facts.paths.get(path) ?? facts.customPointer ?? path;
  const found = {
    page: facts.id,
    console: consoleEntries(observation.console, context.restricted),
    failedRequests: requestFailures(observation.requests, context),
    blocks: blockProblems(observation.frame, nodePointer),
    sketches: sketchProblems(observation, sketchPointer),
    overflow: overflows(observation.frame, facts.paths),
  };
  return {
    ...found,
    failures: failureLines(found, observation.drawn),
    screenshot: "not attached: not taken",
  };
}

/** Why a page gets no screenshot, or undefined when it gets one. */
export function withheldScreenshot(
  page: MockupPageReport,
  how: { single: boolean; restricted: boolean },
): string | undefined {
  if (how.restricted) {
    return "the page draws real blocks, which can show row values";
  }
  if (!how.single && page.failures.length === 0) return "no finding";
  return undefined;
}

/** What the Health panel gave: the design system's contrast alerts, or why they could not be read. */
export type ContrastRead = { alerts: ContrastAlert[] } | { unreadable: string };

/** The report of a run from the page reports and the contrast the Studio read. */
export function assembleReport(
  mockup: string,
  contrast: ContrastRead,
  pages: MockupPageReport[],
): MockupVerifyReport {
  const alerts = "alerts" in contrast ? contrast.alerts : [];
  const failures =
    "unreadable" in contrast
      ? [
          `the Health panel could not be read, so the design's contrast is unchecked: ${contrast.unreadable}`,
        ]
      : [];
  return {
    ok:
      failures.length === 0 &&
      alerts.every(({ severity }) => severity !== "error") &&
      pages.every((page) => page.failures.length === 0),
    mockup,
    failures,
    contrast: alerts,
    pages,
  };
}
