import { join } from "node:path";
import { structureOnly } from "../../config";
import {
  compileSpecWithModules,
  EXPORT_PDF_FILE,
  listAnnotationsInSpec,
  loadModuleContext,
  type MockupName,
  mockupDirectory,
  moduleStates,
  type MockupSpec,
  parseSpec,
  projectCompile,
  readSpecText,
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
import { exportDocument, exportFooter } from "./document";
import {
  describeRefusal,
  type ExportOptions,
  type ExportPlan,
  planExport,
  planScreens,
  planTitleKeys,
  translatedPlan,
} from "./plan";

export * from "./document";
export * from "./jobs";
export * from "./plan";

/** What an export asks: the mockup, where mockups live, the dashboard to draw it in, and the options. */
export interface ExportRequest {
  name: MockupName;
  mockupsDir: string;
  /** The dashboard origin, such as `http://localhost:3001`. */
  origin: string;
  options: ExportOptions;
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
}

/** What the viewer draws of each page of `spec`, by its id. */
async function drawnPages(
  { name, mockupsDir }: ExportRequest,
  spec: MockupSpec,
): Promise<ReadonlyMap<string, PageFacts>> {
  const compiled = await compileSpecWithModules(
    name,
    spec,
    undefined,
    undefined,
    await projectCompile(mockupsDir),
  );
  return new Map(analyzePages(spec, compiled).map((page) => [page.id, page]));
}

/**
 * What an export prints and which pages it draws, or why it cannot start. A
 * PDF in the project shows no picture of a page that draws a registered page's
 * real blocks with `ai.analyst: "structure"`, since the agent that sees no row
 * value can read the project's files.
 *
 * @param writesFile Whether the pictures end in a file of the project.
 */
export async function planRequest(
  request: ExportRequest,
  writesFile: boolean,
): Promise<({ ok: true } & DrawnExport) | RefusedStart> {
  const { name, mockupsDir, origin, options } = request;
  const text = await readSpecText(mockupsDir, name);
  if (text === undefined) {
    return {
      ok: false,
      reason: "no_mockup",
      message: `Mockup "${name}" does not exist: no mockups/${name}/spec.json.`,
    };
  }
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
  const screens = planScreens(plan);
  const drawn = await drawnPages(request, read.spec);
  const withholdsLive = writesFile && structureOnly();
  return {
    ok: true,
    plan,
    screens: screens.map((screen) => screen.pageId),
    capture: {
      name,
      pages: screens
        .filter(
          ({ pageId }) =>
            !(withholdsLive && drawn.get(pageId)?.drawsLiveBlocks === true),
        )
        .map(({ pageId }) => ({
          id: pageId,
          hasBlocks: drawn.get(pageId)?.hasBlocks === true,
        })),
      ...(plan.tenant && { saasTenant: plan.tenant.id }),
      origin,
    },
  };
}

async function startJob(
  request: ExportRequest,
  writesFile: boolean,
  work: (drawn: DrawnExport, control: CaptureControl) => Promise<ExportOutcome>,
): Promise<ExportStart> {
  try {
    const planned = await planRequest(request, writesFile);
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
    true,
    async ({ plan, screens, capture }, control) => {
      const { pdf, drawn } = await captureScreens(
        { ...capture, keys: planTitleKeys(plan) },
        control,
        async (shots, context, words) => ({
          drawn: new Set(shots.keys()),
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
 * customer file of them. Refuses what {@link startExport} refuses.
 */
export function startDrawing({
  saasTenant,
  ...request
}: Omit<ExportRequest, "options"> & {
  saasTenant?: string;
}): Promise<ExportStart> {
  const options = {
    annotations: false,
    includeSchema: false,
    ...(saasTenant !== undefined && { saasTenant }),
  };
  return startJob(
    { ...request, options },
    false,
    ({ screens, capture }, control) =>
      captureScreens(capture, control, async (shots) => ({
        shots,
        printed: {
          screens,
          undrawn: screens.filter((id) => !shots.has(id)),
          schema: false,
        },
      })),
  );
}
