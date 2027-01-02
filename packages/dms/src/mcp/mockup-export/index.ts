import { Logging } from "@antelopejs/interface-core/logging";
import {
  compileSpecWithModules,
  type JsonObject,
  loadModuleContext,
  markSent,
  type MockupName,
  moduleStates,
  type MockupSpec,
  parseSpec,
  parseSpecObject,
  projectCompile,
  readSpecText,
  recordDiskText,
  sealDrawnVersion,
  statePageId,
  unsentReplies,
  withSpecLock,
} from "../../mockup";
import { analyzePages, type PageFacts } from "../mockup-verify/analysis";
import {
  type CaptureControl,
  type CaptureRequest,
  captureScreens,
  type ScreenShots,
} from "./capture";
import { type ExportOutcome, exportJobs, type StartedJob } from "./jobs";
import { describeRefusal, planExport } from "./plan";

export * from "./capture";
export * from "./jobs";
export * from "./plan";
export * from "./page-keys";

/** What an export asks: the mockup, where mockups live, the dashboard to draw it in, and the tenant to draw it as. */
export interface ExportRequest {
  name: MockupName;
  mockupsDir: string;
  /** The dashboard origin, such as `http://localhost:3001`. */
  origin: string;
  /** The id of a tenant of the spec's `fixtures.tenants` to draw every page as, in SaaS mode, which needs a module that provides tenancy, such as saas, installed in the project. Default: the first tenant, when one is. */
  saasTenant?: string;
}

/** What starting an export answers: its job, or why there is none. */
export type ExportStart =
  | ({ ok: true } & StartedJob)
  | {
      ok: false;
      reason: "no_mockup" | "invalid" | "running" | "failed";
      message: string;
    };

type RefusedStart = Extract<ExportStart, { ok: false }>;

interface DrawnExport {
  screens: string[];
  capture: CaptureRequest;
  /** The spec the export draws, which names the version it sends. */
  spec: JsonObject;
  /** The number the history shows for the version it draws; absent when no version holds its spec. */
  version?: number;
}

/** A state of a page the viewer draws: its name, and whether its tree holds a block. */
interface DrawnState {
  name: string;
  hasBlocks: boolean;
}

/** A page as an export draws it: what it holds, its states, and the space it is in when the spec has spaces. */
type DrawnPage = PageFacts & { states: DrawnState[]; space?: string };

/** What the viewer draws of each page of `spec`, by its id, with its states. */
async function drawnPages(
  { name, mockupsDir }: ExportRequest,
  spec: MockupSpec,
): Promise<ReadonlyMap<string, DrawnPage>> {
  const compiled = await compileSpecWithModules(
    name,
    spec,
    await projectCompile(mockupsDir),
  );
  const byId = new Map(compiled.pages.map((page) => [page.id, page]));
  return new Map(
    analyzePages(spec, compiled).map((page) => {
      const { states = [], space } = byId.get(page.id) ?? {};
      return [
        page.id,
        {
          ...page,
          states: states.map((state) => ({
            name: state.name,
            hasBlocks: state.tree.length > 0,
          })),
          ...(space !== undefined && { space }),
        },
      ];
    }),
  );
}

/**
 * Whether a customer file of the space `space` draws a page: one of that
 * space, or one a flow of that space steps on, so its flows show whole. A
 * flow is in a space when one of its steps is on a page of it or of no space,
 * as the Studio's Flows tab lists it. Every page is drawn without a space.
 */
function inScope(
  pages: ReadonlyMap<string, DrawnPage>,
  flows: MockupSpec["flows"] = [],
  space: string | undefined,
): (page: string) => boolean {
  if (space === undefined) return () => true;
  const isOf = (page: string) => {
    const own = pages.get(page)?.space;
    return own === undefined || own === space;
  };
  const reached = new Set(
    flows.flatMap((flow) => {
      const steps = [
        ...flow.steps,
        ...(flow.branches ?? []).flatMap((branch) => branch.steps),
      ];
      return steps.some((step) => isOf(step.page))
        ? steps.map((step) => step.page)
        : [];
    }),
  );
  return (page) => pages.get(page)?.space === space || reached.has(page);
}

/**
 * `spec.json` of `name` as an export draws it, recorded as a version first
 * when an editor or git changed it, with that version sealed: no write folds
 * into it while the export draws, so the version marked sent once the export
 * ends holds what it drew. Answers the number that version shows beside the
 * text, and no text when the mockup has no spec.
 */
function drawnText(
  mockupsDir: string,
  name: MockupName,
): Promise<{ text?: string; version?: number }> {
  return withSpecLock(mockupsDir, name, async () => {
    const text = await readSpecText(mockupsDir, name);
    const spec = text === undefined ? undefined : parseSpecObject(text);
    if (text === undefined || !spec) return { text };
    await recordDiskText(mockupsDir, name, text);
    const version = await sealDrawnVersion(mockupsDir, name, spec);
    return { text, ...(version !== undefined && { version }) };
  });
}

/**
 * Which pages an export draws, or why it cannot start: each page, then each
 * of its states, under the id {@link statePageId} gives it.
 */
export async function planRequest(
  request: ExportRequest,
  space?: string,
): Promise<({ ok: true } & DrawnExport) | RefusedStart> {
  const { name, mockupsDir } = request;
  const { text, version } = await drawnText(mockupsDir, name);
  if (text === undefined) {
    return {
      ok: false,
      reason: "no_mockup",
      message: `Mockup "${name}" does not exist: no mockups/${name}/spec.json.`,
    };
  }
  const planned = await planCapture(request, text, space);
  return planned.ok && version !== undefined
    ? { ...planned, version }
    : planned;
}

/** Which pages an export of the spec `text` of `request`'s mockup draws, as {@link planRequest} says, or why it cannot. */
export async function planCapture(
  request: ExportRequest,
  text: string,
  space?: string,
): Promise<({ ok: true } & DrawnExport) | RefusedStart> {
  const { name, origin, saasTenant } = request;
  const read = parseSpec(text);
  if (!read.ok) {
    return {
      ok: false,
      reason: "invalid",
      message: `The spec of "${name}" does not parse: ${read.issues.map((issue) => `${issue.path || "/"} ${issue.message}`).join("; ")}`,
    };
  }
  const listed = read.spec.modules ?? [];
  const modules = moduleStates(listed, await loadModuleContext(listed));
  const planned = planExport(read.spec, saasTenant, modules);
  if (!planned.ok) {
    return {
      ok: false,
      reason: "invalid",
      message: describeRefusal(planned.refusal),
    };
  }
  const { plan } = planned;
  const drawn = await drawnPages(request, read.spec);
  const screens = plan.pages.filter(inScope(drawn, read.spec.flows, space));
  const targets: CaptureRequest["pages"] = screens.flatMap((pageId) => [
    { id: pageId, hasBlocks: drawn.get(pageId)?.hasBlocks === true },
    ...(drawn.get(pageId)?.states ?? []).map((state) => ({
      id: statePageId(pageId, state.name),
      hasBlocks: state.hasBlocks,
      state: { page: pageId, name: state.name },
    })),
  ]);
  return {
    ok: true,
    spec: parseSpecObject(text) ?? {},
    screens: [
      ...screens,
      ...targets.flatMap(({ id, state }) => (state ? [id] : [])),
    ],
    capture: {
      name,
      pages: targets,
      ...(plan.tenant !== undefined && { saasTenant: plan.tenant }),
      origin,
    },
  };
}

/**
 * Marks the version of `request`'s mockup whose spec the export drew as sent
 * to a customer in a customer file, with the images it drew of its pages. A
 * failure is logged and the export stands.
 */
async function markSentVersion(
  { mockupsDir, name }: ExportRequest,
  spec: JsonObject,
  { images, space }: { images: ScreenShots; space?: string },
): Promise<void> {
  try {
    const marked = await markSent(mockupsDir, name, spec, {
      via: "customer-file",
      images,
      ...(space !== undefined && { space }),
    });
    if (marked === undefined) {
      Logging.Warn(
        `[DMS] mockup "${name}": no version of its history holds the spec the export drew, so none is marked sent`,
      );
    }
  } catch (error) {
    Logging.Warn(
      `[DMS] mockup "${name}": the version the export drew could not be marked sent`,
      error,
    );
  }
}

async function startJob(
  request: ExportRequest,
  work: (drawn: DrawnExport, control: CaptureControl) => Promise<ExportOutcome>,
  space?: string,
): Promise<ExportStart> {
  try {
    const planned = await planRequest(request, space);
    if (!planned.ok) return planned;
    const job = exportJobs.start(
      request.name,
      planned.capture.pages.length,
      (onDrawn, signal) => work(planned, { onDrawn, signal }),
    );
    return job
      ? { ok: true, ...job }
      : {
          ok: false,
          reason: "running",
          message: `An export of "${request.name}" already runs. Wait for it to end, then export again.`,
        };
  } catch (error) {
    return {
      ok: false,
      reason: "failed",
      message: `The export could not run: ${error instanceof Error ? error.message : String(error)}`,
    };
  }
}

/**
 * Starts drawing every page of the mockup in the dashboard's `/studio` viewer,
 * with its states, as a job of `exportJobs` that keeps the PNG of each and
 * writes no file: the viewer makes its customer file of them. With `space`,
 * it draws the pages of that space and those its flows step on. The job names
 * the replies to the customer's comments not sent when the drawing starts:
 * the file may carry those alone, so a reply never reaches the customer
 * before the version it speaks of. The drawn version is marked sent, with the
 * PNGs, and the route stamps those replies sent, only once the viewer saved
 * the file that holds them. Refuses before the job starts a mockup that is
 * missing, a spec or a tenant it cannot draw, a mockup whose export already
 * runs, and a spec it could not read.
 */
export function startDrawing({
  space,
  ...request
}: ExportRequest & { space?: string }): Promise<ExportStart> {
  return startJob(
    request,
    async ({ screens, capture, spec, version }, control) => {
      const replies = await unsentReplies(request.name, request.mockupsDir);
      const drawn = await captureScreens(capture, control, async (shots) => ({
        shots,
        printed: {
          screens,
          undrawn: screens.filter((id) => !shots.has(id)),
          replies: [...replies],
          ...(version !== undefined && { version }),
        },
      }));
      control.signal.throwIfAborted();
      return {
        ...drawn,
        onSaved: () =>
          markSentVersion(request, spec, {
            images: drawn.shots,
            ...(space !== undefined && { space }),
          }),
      };
    },
    space,
  );
}
