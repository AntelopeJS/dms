import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { z } from "zod";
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
  readBody,
  stampSentReplies,
} from "../../mockup";
import { dashboardOrigin } from "../tools/page-verify";
import {
  type ExportJobView,
  exportJobs,
  type ExportStart,
  startDrawing,
  startExport,
} from ".";
import { exportOptionsSchema } from "./plan";

const drawingOptionsSchema = exportOptionsSchema
  .pick({ saasTenant: true })
  .strict();

/** The replies a saved customer file holds, by id. */
const sentRepliesSchema = z
  .object({ replies: z.array(z.string().max(64)).max(10_000) })
  .strict();

/** What starting an export answers: the job to poll, or why the export is refused. */
export type ExportStartAnswer =
  | { ok: true; id: string }
  | { ok: false; message: string };

function startAnswer(started: ExportStart): ExportStartAnswer {
  if (started.ok) return { ok: true, id: started.id };
  if (started.reason === "no_mockup") throw notFound("mockup");
  return { ok: false, message: started.message };
}

/**
 * The routes of the viewer's exports, development only and platform owners
 * only like the rest of the mockup API: `POST /api/mockup/:name/export`
 * starts printing the PDF as a job with the options of its JSON body, and
 * `POST /api/mockup/:name/export/pages` drawing the picture of each page;
 * `GET /api/mockup/:name/export/:id` answers the job's progress, then its
 * outcome; `GET /api/mockup/:name/export/:id/pdf` answers the `export.pdf`
 * it wrote as a download, and `GET /api/mockup/:name/export/:id/pages/:page`
 * the PNG of one page. `POST /api/mockup/:name/export/:id/sent` takes the
 * replies the customer file saved of a drawing holds, and stamps sent those
 * the drawing named: a reply no saved file holds stays for the next one.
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
      return startAnswer(started);
    }

    @Post(":name/export/pages")
    async draw(
      @Parameter("name") rawName: string,
      @JSONBody() body: unknown,
    ): Promise<ExportStartAnswer> {
      await this.assertOwner();
      const name = nameOf(rawName);
      const options = drawingOptionsSchema.safeParse(body ?? {});
      if (!options.success) {
        return { ok: false, message: options.error.message };
      }
      return startAnswer(
        await startDrawing({
          name,
          mockupsDir,
          origin: dashboardOrigin(),
          ...options.data,
        }),
      );
    }

    @Get(":name/export/:id/pages/:page")
    async picture(
      @Parameter("name") rawName: string,
      @Parameter("id") id: string,
      @Parameter("page") page: string,
    ): Promise<void> {
      await this.assertOwner();
      const shot = exportJobs.shot(nameOf(rawName), id, page);
      if (shot === undefined) throw notFound("page");
      const { response } = this.requestContext;
      response.addHeader("Content-Length", String(shot.length));
      response.getWriteStream("image/png").end(shot);
    }

    @Post(":name/export/:id/sent")
    async sent(
      @Parameter("name") rawName: string,
      @Parameter("id") id: string,
      @JSONBody() body: unknown,
    ): Promise<{ sent: string[] }> {
      await this.assertOwner();
      const name = nameOf(rawName);
      const view = exportJobs.status(name, id);
      if (view?.status !== "done" || view.replies === undefined) {
        throw notFound("export");
      }
      const named = new Set(view.replies);
      const { replies } = readBody(sentRepliesSchema, body ?? {});
      const held = new Set(replies.filter((reply) => named.has(reply)));
      return {
        sent: await stampSentReplies(name, held, new Date(), mockupsDir),
      };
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
      if (!exportJobs.wrotePdf(name, id)) throw notFound("export");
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
