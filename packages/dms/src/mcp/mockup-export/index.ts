import { join } from "node:path";
import { structureOnly } from "../../config";
import { Logging } from "@antelopejs/interface-core/logging";
import {
  compileSpecWithModules,
  EXPORT_PDF_FILE,
  type JsonObject,
  listAnnotationsInSpec,
  loadModuleContext,
  markSent,
  type MockupName,
  mockupDirectory,
  moduleStates,
  type MockupSpec,
  parseSpec,
  parseSpecObject,
  projectCompile,
  readSpecText,
  recordDiskText,
  sealDrawnVersion,
  type SentVia,
  statePageId,
  unsentReplies,
  withSpecLock,
  writeAtomically,
} from "../../mockup";
import { analyzePages, type PageFacts } from "../mockup-verify/analysis";
import {
  type CaptureControl,
  type CaptureRequest,
  captureScreens,
  printSheet,
} from "./capture";
import { type ExportOutcome, exportJobs, type StartedJob } from "./jobs";
import { exportDocument, exportFooter, type ScreenShots } from "./document";
import {
  describeRefusal,
  type ExportOptions,
  type ExportPlan,
  planExport,
  planScreens,
  planTitleKeys,
  translatedPlan,
} from "./plan";

export * from "./capture";
export * from "./document";
export * from "./jobs";
export * from "./plan";
export * from "./page-keys";

/** What an export asks: the mockup, where mockups live, the dashboard to draw it in, and the options. */
export interface ExportRequest {
  name: MockupName;
  mockupsDir: string;
  /** The dashboard origin, such as `http://localhost:3001`. */
  origin: string;
  options: ExportOptions;
  /** Whether the caller reads the job's status as it runs, as the Studio does: the job stops once nobody read it for 5 minutes. */
  polled?: boolean;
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
  plan: ExportPlan;
  screens: string[];
  capture: CaptureRequest;
  /** The spec the export draws, which names the version it sends. */
  spec: JsonObject;
  /** The number the history shows for the version it draws; absent when no version holds its spec. */
  version?: number;
}

/** What an export makes of the pages it draws: a PDF in the project, or the pictures of the customer file, which shows each page's states too. */
export type ExportUse = "pdf" | "customer-file";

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
 * What an export prints and which pages it draws, or why it cannot start. A
 * PDF in the project shows no picture of a page that draws a registered page's
 * real blocks with `ai.analyst: "structure"`, since the agent that sees no row
 * value can read the project's files. The customer file draws each state of a
 * page after the page, under the id {@link statePageId} gives it.
 */
export async function planRequest(
  request: ExportRequest,
  use: ExportUse,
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
  const planned = await planCapture(request, text, use, space);
  return planned.ok && version !== undefined
    ? { ...planned, version }
    : planned;
}

/** What an export of the spec `text` of `request`'s mockup prints and which pages it draws, as {@link planRequest} says, or why it cannot. */
export async function planCapture(
  request: ExportRequest,
  text: string,
  use: ExportUse,
  space?: string,
): Promise<({ ok: true } & DrawnExport) | RefusedStart> {
  const { name, mockupsDir, origin, options } = request;
  const read = parseSpec(text);
  if (!read.ok) {
    return {
      ok: false,
      reason: "invalid",
      message: `The spec of "${name}" does not parse: ${read.issues.map((issue) => `${issue.path || "/"} ${issue.message}`).join("; ")}`,
    };
  }
  const notes = (await listAnnotationsInSpec(name, mockupsDir)) ?? [];
  const listed = read.spec.modules ?? [];
  const modules = moduleStates(listed, await loadModuleContext(listed));
  const planned = planExport(read.spec, notes, options, new Date(), modules);
  if (!planned.ok) {
    return {
      ok: false,
      reason: "invalid",
      message: describeRefusal(planned.refusal),
    };
  }
  const { plan } = planned;
  const drawn = await drawnPages(request, read.spec);
  const withholdsLive = use === "pdf" && structureOnly();
  const isKept = inScope(drawn, read.spec.flows, space);
  const screens = planScreens(plan).filter(({ pageId }) => isKept(pageId));
  const targets: CaptureRequest["pages"] = screens
    .filter(
      ({ pageId }) =>
        !(withholdsLive && drawn.get(pageId)?.drawsLiveBlocks === true),
    )
    .flatMap(({ pageId }) => [
      { id: pageId, hasBlocks: drawn.get(pageId)?.hasBlocks === true },
      ...(use === "customer-file"
        ? (drawn.get(pageId)?.states ?? []).map((state) => ({
            id: statePageId(pageId, state.name),
            hasBlocks: state.hasBlocks,
            state: { page: pageId, name: state.name },
          }))
        : []),
    ]);
  return {
    ok: true,
    plan,
    spec: parseSpecObject(text) ?? {},
    screens: [
      ...screens.map((screen) => screen.pageId),
      ...targets.flatMap(({ id, state }) => (state ? [id] : [])),
    ],
    capture: {
      name,
      pages: targets,
      ...(plan.tenant && { saasTenant: plan.tenant.id }),
      origin,
    },
  };
}

/**
 * Marks the version of `request`'s mockup whose spec the export drew as sent
 * to a customer, with the images it drew of its pages. A failure is logged and
 * the export stands.
 */
async function markSentVersion(
  { mockupsDir, name }: ExportRequest,
  spec: JsonObject,
  { via, images, space }: { via: SentVia; images: ScreenShots; space?: string },
): Promise<void> {
  try {
    const marked = await markSent(mockupsDir, name, spec, {
      via,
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
  use: ExportUse,
  work: (drawn: DrawnExport, control: CaptureControl) => Promise<ExportOutcome>,
  space?: string,
): Promise<ExportStart> {
  try {
    const planned = await planRequest(request, use, space);
    if (!planned.ok) return planned;
    const job = exportJobs.start(
      request.name,
      planned.capture.pages.length,
      (onDrawn, signal) => work(planned, { onDrawn, signal }),
      { polled: request.polled === true },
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
 * Starts printing the mockup `name` to `mockups/<name>/export.pdf` as a job
 * of `exportJobs`: a cover with its title, the date, its counts and contents
 * grouped by module, one sheet per screen drawn in the dashboard's `/studio`
 * viewer with its menu path, mode, blocks and, when asked, its open
 * annotations, then its data model when asked and the spec has entities.
 * Refuses before the job starts a mockup that is missing, a spec or options
 * it cannot print, a mockup whose export already runs, and a spec it could
 * not read.
 */
export function startExport(request: ExportRequest): Promise<ExportStart> {
  const { name, mockupsDir } = request;
  return startJob(
    request,
    "pdf",
    async ({ plan, screens, capture, spec }, control) => {
      const { pdf, drawn, pictures } = await captureScreens(
        { ...capture, keys: planTitleKeys(plan) },
        control,
        async (shots, context, words) => ({
          drawn: new Set(shots.keys()),
          pictures: shots,
          pdf: await printSheet(context, {
            html: exportDocument(translatedPlan(plan, words), name, shots),
            pdf: {
              format: "A4",
              printBackground: true,
              displayHeaderFooter: true,
              headerTemplate: "<span></span>",
              footerTemplate: exportFooter(plan),
              preferCSSPageSize: true,
            },
          }),
        }),
      );
      control.signal.throwIfAborted();
      await writeAtomically(
        join(mockupDirectory(mockupsDir, name), EXPORT_PDF_FILE),
        pdf,
      );
      await markSentVersion(request, spec, { via: "pdf", images: pictures });
      return {
        printed: {
          screens,
          undrawn: screens.filter((id) => !drawn.has(id)),
          schema: plan.schema !== undefined,
        },
      };
    },
  );
}

/**
 * Starts drawing every page of the mockup as {@link startExport} does, as a
 * job that keeps the PNG of each and writes no file: the viewer makes its
 * customer file of them. With `space`, it draws the pages of that space and
 * those its flows step on. The job names the replies to the customer's
 * comments not sent when the drawing starts: the file may carry those alone,
 * so a reply never reaches the customer before the version it speaks of. The
 * drawn version is marked sent, with the PNGs, and the route stamps those
 * replies sent, only once the viewer saved the file that holds them. Refuses
 * what {@link startExport} refuses.
 */
export function startDrawing({
  saasTenant,
  space,
  ...request
}: Omit<ExportRequest, "options"> & {
  saasTenant?: string;
  space?: string;
}): Promise<ExportStart> {
  const options = {
    annotations: false,
    includeSchema: false,
    ...(saasTenant !== undefined && { saasTenant }),
  };
  const drawing = { ...request, options };
  return startJob(
    drawing,
    "customer-file",
    async ({ screens, capture, spec, version }, control) => {
      const replies = await unsentReplies(request.name, request.mockupsDir);
      const drawn = await captureScreens(capture, control, async (shots) => ({
        shots,
        printed: {
          screens,
          undrawn: screens.filter((id) => !shots.has(id)),
          schema: false,
          replies: [...replies],
          ...(version !== undefined && { version }),
        },
      }));
      control.signal.throwIfAborted();
      return {
        ...drawn,
        onSaved: () =>
          markSentVersion(drawing, spec, {
            via: "customer-file",
            images: drawn.shots,
            ...(space !== undefined && { space }),
          }),
      };
    },
    space,
  );
}
