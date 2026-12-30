import { readFile, rm } from "node:fs/promises";
import { join, resolve } from "node:path";
import { Logging } from "@antelopejs/interface-core/logging";
import { z } from "zod";
import { queued } from "../utils";
import {
  BUILD_FILE,
  MISSING_FILE,
  mockupDirectory,
  parseFsError,
  writeAtomically,
} from "./files";
import type { MockupName, MockupPageState } from "./model";
import { relativeRouteSchema } from "./route-patterns";

const JSON_INDENT = 2;
const FILE_VERSION = 1;

/** How long the error an agent reports of a page can be. */
export const MAX_BUILD_ERROR = 2000;

/** What an agent can say of a page it builds. */
export const BUILD_REPORTS = [
  "building",
  "checking",
  "built",
  "failed",
] as const;

const pageFields = {
  /** The id of the page the viewer draws. */
  id: z.string(),
  title: z.string(),
  /** When the page took this state. */
  at: z.string(),
};

/** A page of a build and how far it is: it waits until the agent takes it. */
const buildPageSchema = z.discriminatedUnion("state", [
  z.object({
    ...pageFields,
    state: z.enum(["waiting", "building", "checking"]),
  }),
  z.object({
    ...pageFields,
    state: z.literal("built"),
    /** The page's route in the app, as the agent gave it. */
    path: relativeRouteSchema.optional(),
  }),
  z.object({ ...pageFields, state: z.literal("failed"), error: z.string() }),
]);

const buildRunSchema = z.object({
  version: z.literal(FILE_VERSION),
  /** When the user started the build in the Studio, which approves it. */
  startedAt: z.string(),
  startedBy: z.string(),
  /** When the last news of it came: its start, a report of the agent, or a page the user ran again. */
  newsAt: z.string(),
  pages: z.array(buildPageSchema).min(1),
});

/**
 * A build the user started in the Studio, kept in `build.json`: the pages
 * ticked, which are the ones approved, and how far each is.
 */
export type MockupBuildRun = z.infer<typeof buildRunSchema>;

/** What an agent reports of one page. */
export type BuildReport =
  | { page: string; state: "building" | "checking" }
  | { page: string; state: "built"; path?: string }
  | { page: string; state: "failed"; error: string };

/** The pages asked for cannot be started: one the build does not handle, or ones to sync first. */
export type BuildRefusal =
  | { kind: "unknown_page" }
  | { kind: "sync_first"; titles: string[] };

function buildPath(mockupsDir: string, name: MockupName): string {
  return join(mockupDirectory(mockupsDir, name), BUILD_FILE);
}

/** The build of `name` the Studio started, or undefined when there is none. A file that is no build reads as none, and says so in the log. */
export async function readBuildRun(
  mockupsDir: string,
  name: MockupName,
): Promise<MockupBuildRun | undefined> {
  try {
    const text = await readFile(buildPath(mockupsDir, name), "utf8");
    return buildRunSchema.parse(JSON.parse(text));
  } catch (error) {
    if (parseFsError(error).code !== MISSING_FILE) {
      Logging.Warn(`[DMS] mockup "${name}": ${BUILD_FILE} is no build`, error);
    }
    return undefined;
  }
}

/** Whether each page of `run` was built or failed. */
export function isBuildOver(run: MockupBuildRun): boolean {
  return run.pages.every(
    ({ state }) => state === "built" || state === "failed",
  );
}

/** Whether a build handles `page`: it updates one related to a built page, and creates any other but one the mockup drew itself. It leaves out one drawn as a single sketch. */
function isHandled(page: MockupPageState): boolean {
  return !page.custom && (page.built !== undefined || !page.generated);
}

/**
 * The pages of `pages` a build of `ids` builds, in the mockup's order, or
 * why it cannot start: an id is of no page a build handles, or the built page
 * of one changed since the mockup read it, a change the build would lose.
 */
export function pagesToBuild(
  pages: readonly MockupPageState[],
  ids: ReadonlySet<string>,
): MockupPageState[] | BuildRefusal {
  const asked = pages.filter((page) => ids.has(page.id) && isHandled(page));
  if (asked.length !== ids.size) return { kind: "unknown_page" };
  const stale = asked.filter(
    ({ built }) => built?.builtChanged && !built.unreadable,
  );
  return stale.length > 0
    ? { kind: "sync_first", titles: stale.map(({ title }) => title) }
    : asked;
}

/** Changes the build of `name` with nothing else writing it meanwhile: `change` answers the run to keep and what to tell the caller. */
function changeBuild<Answer extends { kind: string }>(
  mockupsDir: string,
  name: MockupName,
  change: (
    run: MockupBuildRun | undefined,
    now: string,
  ) => MockupBuildRun | Answer,
): Promise<{ kind: "saved"; run: MockupBuildRun } | Answer> {
  const path = buildPath(mockupsDir, name);
  return queued(resolve(path), async () => {
    const run = await readBuildRun(mockupsDir, name);
    const next = change(run, new Date().toISOString());
    if ("kind" in next) return next;
    await writeAtomically(path, `${JSON.stringify(next, null, JSON_INDENT)}\n`);
    return { kind: "saved", run: next };
  });
}

/** Starts a build of `pages` in place of one that is over. */
export function startBuildRun(
  mockupsDir: string,
  name: MockupName,
  pages: readonly Pick<MockupPageState, "id" | "title">[],
  startedBy: string,
) {
  return changeBuild<{ kind: "running" }>(mockupsDir, name, (run, now) =>
    run && !isBuildOver(run)
      ? { kind: "running" }
      : {
          version: FILE_VERSION,
          startedAt: now,
          startedBy,
          newsAt: now,
          pages: pages.map(({ id, title }) => ({
            id,
            title,
            state: "waiting",
            at: now,
          })),
        },
  );
}

/** Has the pages `ids` of the build, none of them built, wait for the agent again. */
export function retryBuildPages(
  mockupsDir: string,
  name: MockupName,
  ids: ReadonlySet<string>,
) {
  return changeBuild<{ kind: "no_run" } | { kind: "unknown_page" }>(
    mockupsDir,
    name,
    (run, now) => {
      if (!run) return { kind: "no_run" };
      const again = run.pages.filter(
        ({ id, state }) => ids.has(id) && state !== "built",
      );
      if (again.length !== ids.size) return { kind: "unknown_page" };
      return {
        ...run,
        newsAt: now,
        pages: run.pages.map((page) =>
          ids.has(page.id)
            ? { id: page.id, title: page.title, state: "waiting", at: now }
            : page,
        ),
      };
    },
  );
}

/** Notes what the agent says of one page, and that news came. */
export function reportBuildPage(
  mockupsDir: string,
  name: MockupName,
  { page: id, ...reported }: BuildReport,
) {
  return changeBuild<{ kind: "no_run" } | { kind: "unknown_page" }>(
    mockupsDir,
    name,
    (run, now) => {
      if (!run) return { kind: "no_run" };
      if (!run.pages.some((page) => page.id === id)) {
        return { kind: "unknown_page" };
      }
      return {
        ...run,
        newsAt: now,
        pages: run.pages.map((page) =>
          page.id === id
            ? {
                id,
                title: page.title,
                at: page.state === reported.state ? page.at : now,
                ...reported,
              }
            : page,
        ),
      };
    },
  );
}

/** Forgets the build of `name`: the approval goes with it. */
export function endBuildRun(
  mockupsDir: string,
  name: MockupName,
): Promise<void> {
  const path = buildPath(mockupsDir, name);
  return queued(resolve(path), () => rm(path, { force: true }));
}
