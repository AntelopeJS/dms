import { join } from "node:path";
import {
  EXPORT_PDF_FILE,
  listAnnotationsInSpec,
  loadModuleContext,
  type MockupName,
  mockupDirectory,
  moduleStates,
  parseSpec,
  readSpecText,
  writeAtomically,
} from "../../mockup";
import { captureAndPrint } from "./capture";
import { exportJobs, type StartedJob } from "./jobs";
import { exportDocument, exportFooter } from "./document";
import {
  describeRefusal,
  type ExportOptions,
  planExport,
  planScreens,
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

/**
 * Starts printing the mockup `name` to `mockups/<name>/export.pdf` as a job
 * of `exportJobs`: a cover with its title, the date, its counts and contents
 * grouped by module, one sheet per screen drawn in the dashboard's `/mockup`
 * viewer with its menu path, mode, blocks and, when asked, its open
 * annotations, then its data model when asked and the spec has entities.
 * Refuses before the job starts a mockup that is missing, a spec or options
 * it cannot print, a mockup whose export already runs, and a spec it could
 * not read.
 */
export async function startExport(
  request: ExportRequest,
): Promise<ExportStart> {
  try {
    return await startPrinting(request);
  } catch (error) {
    return {
      ok: false,
      reason: "failed",
      message: `The export could not run: ${error instanceof Error ? error.message : String(error)}`,
    };
  }
}

async function startPrinting(request: ExportRequest): Promise<ExportStart> {
  const { name, mockupsDir, options } = request;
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
  const printed = planScreens(plan);
  const screens = printed.map((screen) => screen.pageId);
  const job = exportJobs.start(
    name,
    screens.length,
    async (onDrawn, signal) => {
      let drawn: ReadonlySet<string> = new Set();
      const pdf = await captureAndPrint(
        {
          name,
          pages: printed.map((screen) => ({
            id: screen.pageId,
            hasBlocks: screen.blocks.length > 0,
          })),
          ...(plan.tenant && { saasTenant: plan.tenant.id }),
          origin: request.origin,
        },
        (shots) => {
          drawn = new Set(shots.keys());
          return {
            html: exportDocument(plan, name, shots),
            pdf: {
              format: "A4",
              printBackground: true,
              displayHeaderFooter: true,
              headerTemplate: "<span></span>",
              footerTemplate: exportFooter(plan),
              preferCSSPageSize: true,
            },
          };
        },
        { onDrawn, signal },
      );
      signal.throwIfAborted();
      await writeAtomically(
        join(mockupDirectory(mockupsDir, name), EXPORT_PDF_FILE),
        pdf,
      );
      return {
        screens,
        undrawn: screens.filter((id) => !drawn.has(id)),
        schema: plan.schema !== undefined,
      };
    },
  );
  if (job === undefined) {
    return {
      ok: false,
      reason: "running",
      message: `An export of "${name}" already runs. Wait for it to end, then export again.`,
    };
  }
  return { ok: true, ...job };
}
