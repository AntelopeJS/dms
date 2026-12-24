import { isString } from "../../../../dms-core/app/utils/type-check";
import { formatRelativeDistance } from "#dms-core/app/utils/formatter";
import { isOptionalString, isRecord } from "./recordGuards";

/** The stream's event for a mockup's build: `{ run }`, `null` when there is none. */
export const MOCKUP_BUILD_EVENT = "build";

/** How far a page of a build is: it waits until the agent takes it. */
export const MOCKUP_BUILD_STATES = [
  "waiting",
  "building",
  "checking",
  "built",
  "failed",
] as const;

export type MockupBuildState = (typeof MOCKUP_BUILD_STATES)[number];

/** The one look of each state of a page of a build: no two share an icon, so the colour is never the only sign. */
export const BUILD_STATE_LOOK: Readonly<
  Record<MockupBuildState, { icon: string; text: string }>
> = {
  waiting: { icon: "i-ph-clock", text: "text-muted" },
  building: { icon: "i-ph-hammer-fill", text: "text-info" },
  checking: { icon: "i-ph-magnifying-glass-bold", text: "text-warning" },
  built: { icon: "i-ph-check-circle-fill", text: "text-success" },
  failed: { icon: "i-ph-x-circle-fill", text: "text-error" },
};

/** A page of a build, as the server keeps it. */
export interface MockupBuildPage {
  id: string;
  title: string;
  state: MockupBuildState;
  /** When the page took this state, ISO 8601. */
  at: string;
  /** What went wrong, on a page that failed. */
  error?: string;
  /** The page's route in the app, on a page built, when the agent gave it. */
  path?: string;
}

/** A build the user started in the Studio: the pages ticked, and how far each is. */
export interface MockupBuildRun {
  startedAt: string;
  startedBy: string;
  /** When the last news of it came, ISO 8601. */
  newsAt: string;
  pages: MockupBuildPage[];
}

/** How long a build goes on without news before the Studio says the agent may have stopped: the `mockup_report_build` tool tells the agent so. */
export const BUILD_SILENCE_MS = 5 * 60_000;

const MINUTE_MS = 60_000;
const SECOND_MS = 1000;

function isBuildState(
  value: Parameters<typeof isString>[0],
): value is MockupBuildState {
  const states: readonly string[] = MOCKUP_BUILD_STATES;
  return isString(value) && states.includes(value);
}

function isBuildPage(
  value: Parameters<typeof isRecord>[0],
): value is MockupBuildPage {
  return (
    isRecord(value) &&
    isString(value.id) &&
    isString(value.title) &&
    isBuildState(value.state) &&
    isString(value.at) &&
    (value.state === "failed"
      ? isString(value.error)
      : value.error === undefined) &&
    isOptionalString(value.path)
  );
}

function isBuildRun(
  value: Parameters<typeof isRecord>[0],
): value is MockupBuildRun {
  return (
    isRecord(value) &&
    isString(value.startedAt) &&
    isString(value.startedBy) &&
    isString(value.newsAt) &&
    Array.isArray(value.pages) &&
    value.pages.length > 0 &&
    value.pages.every(isBuildPage)
  );
}

/** The build a request to start or run it again answers, or undefined when the answer is not one. */
export function parseBuildRun(
  value: Parameters<typeof isRecord>[0],
): MockupBuildRun | undefined {
  return isBuildRun(value) ? value : undefined;
}

/** The `{ run }` of a build event, or undefined when it is not one. */
export function parseBuildEvent(
  value: Parameters<typeof isRecord>[0],
): { run: MockupBuildRun | null } | undefined {
  if (!isRecord(value)) return undefined;
  const { run } = value;
  return run === null || isBuildRun(run) ? { run } : undefined;
}

/** Whether a page is done with: built or failed. */
export function isPageOver({ state }: Pick<MockupBuildPage, "state">): boolean {
  return state === "built" || state === "failed";
}

export function isBuildOver(run: MockupBuildRun): boolean {
  return run.pages.every(isPageOver);
}

/** Whether a build that is not over had no news for {@link BUILD_SILENCE_MS}, `now` in milliseconds. */
export function isBuildSilent(run: MockupBuildRun, now: number): boolean {
  return (
    !isBuildOver(run) &&
    now - new Date(run.newsAt).getTime() >= BUILD_SILENCE_MS
  );
}

/** Whether no agent said anything since the user started the build or ran a page of it again: the last news is the user's own. */
export function isBuildUntaken(run: MockupBuildRun): boolean {
  return run.pages.some(
    ({ state, at }) => state === "waiting" && at === run.newsAt,
  );
}

/** "12 seconds ago", "6 minutes ago": when the last news of `run` came. Never in the future, however far the server's clock is ahead. */
export function buildNewsAge(
  run: Pick<MockupBuildRun, "newsAt">,
  locale: string,
  now: number,
): string {
  const at = Math.min(new Date(run.newsAt).getTime(), now);
  if (now - at >= MINUTE_MS) return formatRelativeDistance(at, locale, { now });
  return new Intl.RelativeTimeFormat(locale, { numeric: "auto" }).format(
    Math.round((at - now) / SECOND_MS),
    "second",
  );
}
