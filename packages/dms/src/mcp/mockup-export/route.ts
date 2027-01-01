import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { z } from "zod";
import {
  Controller,
  Get,
  HTTPResult,
  JSONBody,
  Parameter,
  Post,
  Put,
  RawBody,
  ReadBody,
} from "@antelopejs/interface-api";
import {
  EXPORT_PDF_FILE,
  MOCKUP_API,
  type MockupName,
  MockupOwnerController,
  type SentVia,
  mockupDirectory,
  nameOf,
  notFound,
  pageIdSchema,
  readBody,
  parsed,
  stampSentQuestions,
  stampSentReplies,
} from "../../mockup";
import {
  keepPreparedImage,
  MAX_PREPARED_IMAGE_BYTES,
  missingImages,
  parseDigest,
  preparedFileSchema,
  writePrepared,
} from "../../mockup/staging";
import { dashboardOrigin } from "../tools/page-verify";
import {
  type ExportJobView,
  exportJobs,
  type ExportStart,
  startDrawing,
  startExport,
} from ".";
import { exportOptionsSchema } from "./plan";

/** What a customer file draws: the tenant SaaS mode shows, and the one space it holds, none for every page. */
const drawingOptionsSchema = exportOptionsSchema
  .pick({ saasTenant: true })
  .extend({ space: pageIdSchema.optional() })
  .strict();

/** The replies and the questions a saved customer file holds, by id. */
const sentRepliesSchema = z
  .object({
    replies: z.array(z.string().max(64)).max(10_000),
    questions: z.array(z.number().int().positive()).max(10_000).optional(),
  })
  .strict();

/** What preparing a drawing for the staging takes: the file, without its images, and the replies and questions it holds. */
const prepareSchema = sentRepliesSchema.extend({ file: preparedFileSchema });

/** The most the prepared file holds, its images apart. */
const PREPARE_BODY_LIMIT = 8 * 1024 * 1024;

const HTTP_BAD_REQUEST = 400;

/** The 400 of an image refused for the staging, by why. */
const IMAGE_REFUSALS = {
  digest: "$dms.refusals.mockup.prepared_image_digest",
  type: "$dms.refusals.mockup.prepared_image_type",
} as const;

/** What starting an export answers: the job to poll, or why the export is refused. */
export type ExportStartAnswer =
  | { ok: true; id: string }
  | { ok: false; message: string };

function startAnswer(started: ExportStart): ExportStartAnswer {
  if (started.ok) return { ok: true, id: started.id };
  if (started.reason === "no_mockup") throw notFound("mockup");
  return { ok: false, message: started.message };
}

/** What a saved customer file of the drawing `id` of `name` holds, marked sent as `via` says: its version, the replies it named and its questions. */
async function markSaved(
  name: MockupName,
  id: string,
  { replies, questions = [] }: z.infer<typeof sentRepliesSchema>,
  mockupsDir: string,
  via: SentVia = "customer-file",
): Promise<{ sent: string[]; questions: number[] }> {
  const view = exportJobs.status(name, id);
  if (view?.status !== "done" || view.replies === undefined) {
    throw notFound("export");
  }
  const named = new Set(view.replies);
  const held = new Set(replies.filter((reply) => named.has(reply)));
  const now = new Date();
  await exportJobs.saved(name, id, via);
  return {
    sent: await stampSentReplies(
      name,
      held,
      now,
      mockupsDir,
      via === "staging",
    ),
    questions:
      (await stampSentQuestions(name, new Set(questions), now, mockupsDir)) ??
      [],
  };
}

/**
 * The routes of the viewer's exports, development only and platform owners
 * only like the rest of the mockup API: `POST /api/mockup/:name/export`
 * starts printing the PDF as a job with the options of its JSON body, and
 * `POST /api/mockup/:name/export/pages` drawing the picture of each page;
 * `GET /api/mockup/:name/export/:id` answers the job's progress, then its
 * outcome, and a job it has not answered for 5 minutes stops; `GET /api/mockup/:name/export/:id/pdf` answers the `export.pdf`
 * it wrote as a download, and `GET /api/mockup/:name/export/:id/pages/:page`
 * the PNG of one page. `POST /api/mockup/:name/export/:id/sent` says the
 * customer file of a drawing was saved: it marks the drawn version sent with
 * its pictures, stamps sent the replies the file holds that the drawing named
 * and the questions it holds, and writes down the number each question shows.
 * A reply, a question or a version no saved file holds stays for the next one.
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
        polled: true,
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
          polled: true,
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
    ): Promise<{ sent: string[]; questions: number[] }> {
      await this.assertOwner();
      return markSaved(
        nameOf(rawName),
        id,
        readBody(sentRepliesSchema, body ?? {}),
        mockupsDir,
      );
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

/**
 * The routes that prepare a customer file for the staging, in the mockup's
 * `staging/` folder: `PUT /api/mockup/:name/staging/images/:digest` keeps
 * one of its images, and `POST /api/mockup/:name/export/:id/staging` the
 * file of the drawing `id`, whose version, replies and questions are marked
 * sent as the export of a file marks them, the version sent on the staging.
 * The staging reads the folder once the team deploys it.
 */
export function registerStagingPrepareRoute(mockupsDir: string) {
  class StagingPrepareController extends Controller(
    MOCKUP_API,
    MockupOwnerController,
  ) {
    @Put(":name/staging/images/:digest")
    async keepImage(
      @Parameter("name") rawName: string,
      @Parameter("digest") rawDigest: string,
      @RawBody(MAX_PREPARED_IMAGE_BYTES) bytes: Buffer,
    ): Promise<{ digest: string }> {
      await this.assertOwner();
      const digest = parseDigest(rawDigest);
      if (!digest) throw notFound("capture");
      const refused = await keepPreparedImage(
        mockupsDir,
        nameOf(rawName),
        digest,
        bytes,
      );
      if (refused) {
        throw new HTTPResult(HTTP_BAD_REQUEST, {
          message: IMAGE_REFUSALS[refused],
        });
      }
      return { digest };
    }

    @Post(":name/export/:id/staging")
    async prepare(
      @Parameter("name") rawName: string,
      @Parameter("id") id: string,
    ): Promise<{ sent: string[]; questions: number[] }> {
      await this.assertOwner();
      const name = nameOf(rawName);
      const { file, ...held } = parsed(
        prepareSchema,
        await ReadBody(this.requestContext, PREPARE_BODY_LIMIT),
      );
      if ((await missingImages(mockupsDir, name, file)).length > 0) {
        throw new HTTPResult(HTTP_BAD_REQUEST, {
          message: "$dms.refusals.mockup.prepared_image_missing",
        });
      }
      const view = exportJobs.status(name, id);
      if (view?.status !== "done" || view.replies === undefined) {
        throw notFound("export");
      }
      await writePrepared(mockupsDir, name, file);
      return markSaved(name, id, held, mockupsDir, "staging");
    }
  }
  return StagingPrepareController;
}
