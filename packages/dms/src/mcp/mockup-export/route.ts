import { readFile } from "node:fs/promises";
import { join } from "node:path";
import {
  Controller,
  Get,
  JSONBody,
  Parameter,
  Post,
} from "@antelopejs/interface-api";
import {
  EXPORT_PDF_FILE,
  MOCKUP_API,
  MockupOwnerController,
  mockupDirectory,
  nameOf,
  notFound,
} from "../../mockup";
import { dashboardOrigin } from "../tools/page-verify";
import { type ExportJobView, exportJobs, startExport } from ".";
import { exportOptionsSchema } from "./plan";

/** What starting an export answers: the job to poll, or why the export is refused. */
export type ExportStartAnswer =
  | { ok: true; id: string }
  | { ok: false; message: string };

/**
 * The routes of the viewer's Export PDF button, development only and
 * platform owners only like the rest of the mockup API:
 * `POST /api/mockup/:name/export` starts the export as a job with the
 * options of its JSON body, `GET /api/mockup/:name/export/:id` answers its
 * progress, then its outcome, and `GET /api/mockup/:name/export/:id/pdf`
 * answers the `export.pdf` it wrote as a download.
 */
export function registerMockupExportRoute(mockupsDir: string) {
  class MockupExportController extends Controller(
    MOCKUP_API,
    MockupOwnerController,
  ) {
    @Post(":name/export")
    async start(
      @Parameter("name") rawName: string,
      @JSONBody() body: unknown,
    ): Promise<ExportStartAnswer> {
      await this.assertOwner();
      const name = nameOf(rawName);
      const options = exportOptionsSchema.safeParse(body ?? {});
      if (!options.success) {
        return { ok: false, message: options.error.message };
      }
      const started = await startExport({
        name,
        mockupsDir,
        origin: dashboardOrigin(),
        options: options.data,
      });
      if (started.ok) return { ok: true, id: started.id };
      if (started.reason === "no_mockup") throw notFound("mockup");
      return { ok: false, message: started.message };
    }

    @Get(":name/export/:id")
    async status(
      @Parameter("name") rawName: string,
      @Parameter("id") id: string,
    ): Promise<ExportJobView> {
      await this.assertOwner();
      const view = exportJobs.status(nameOf(rawName), id);
      if (view === undefined) throw notFound("export");
      return view;
    }

    @Get(":name/export/:id/pdf")
    async download(
      @Parameter("name") rawName: string,
      @Parameter("id") id: string,
    ): Promise<void> {
      await this.assertOwner();
      const name = nameOf(rawName);
      if (exportJobs.status(name, id)?.status !== "done") {
        throw notFound("export");
      }
      const pdf = await readFile(
        join(mockupDirectory(mockupsDir, name), EXPORT_PDF_FILE),
      );
      const { response } = this.requestContext;
      response.addHeader(
        "Content-Disposition",
        `attachment; filename="${name}.pdf"`,
      );
      response.addHeader("Content-Length", String(pdf.length));
      response.addHeader(
        "Access-Control-Expose-Headers",
        "Content-Disposition, Content-Length",
      );
      response.getWriteStream("application/pdf").end(pdf);
    }
  }
  return MockupExportController;
}
