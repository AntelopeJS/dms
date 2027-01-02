import { z } from "zod";
import {
  Controller,
  Get,
  JSONBody,
  Parameter,
  Post,
} from "@antelopejs/interface-api";
import {
  MOCKUP_API,
  type MockupName,
  MockupOwnerController,
  nameOf,
  notFound,
  pageIdSchema,
  readBody,
  stampSentQuestions,
  stampSentReplies,
  type ViewPicture,
} from "../../mockup";
import { dashboardOrigin } from "../tools/page-verify";
import {
  type DrawingAhead,
  type ExportJobView,
  exportJobs,
  type ExportStart,
  startDrawing,
} from ".";

/** What a customer file draws: the tenant SaaS mode shows, and the one space it holds, none for every page. */
const drawingOptionsSchema = z
  .object({
    saasTenant: z.string().min(1).optional(),
    space: pageIdSchema.optional(),
  })
  .strict();

/** The replies and the questions a saved customer file holds, by id. */
const sentRepliesSchema = z
  .object({
    replies: z.array(z.string().max(64)).max(10_000),
    questions: z.array(z.number().int().positive()).max(10_000).optional(),
  })
  .strict();

/** What the pictures of a finished export answer: the picture of each page and state, by its id, and each of their images as a data URL, by digest. */
export interface ExportPicturesAnswer {
  pages: Record<string, ViewPicture>;
  images: Record<string, string>;
}

/** What starting an export answers: the job to poll, or why the export is refused. */
export type ExportStartAnswer =
  | { ok: true; id: string }
  | { ok: false; message: string };

function startAnswer(started: ExportStart): ExportStartAnswer {
  if (started.ok) return { ok: true, id: started.id };
  if (started.reason === "no_mockup") throw notFound("mockup");
  return { ok: false, message: started.message };
}

/** What a saved customer file of the drawing `id` of `name` holds, marked sent: its version, the replies it named and its questions. */
async function markSaved(
  name: MockupName,
  id: string,
  { replies, questions = [] }: z.infer<typeof sentRepliesSchema>,
  mockupsDir: string,
): Promise<{ sent: string[]; questions: number[] }> {
  const view = exportJobs.status(name, id);
  if (view?.status !== "done") throw notFound("export");
  const named = new Set(view.replies);
  const held = new Set(replies.filter((reply) => named.has(reply)));
  const now = new Date();
  await exportJobs.saved(name, id);
  return {
    sent: await stampSentReplies(name, held, now, mockupsDir),
    questions:
      (await stampSentQuestions(name, new Set(questions), now, mockupsDir)) ??
      [],
  };
}

/**
 * The routes of the viewer's customer file, development only and platform
 * owners only like the rest of the mockup API:
 * `POST /api/mockup/:name/export/pages` starts drawing the picture of each
 * page as a job with the options of its JSON body;
 * `GET /api/mockup/:name/export/:id` answers the job's progress, then its
 * outcome, and a job it has not answered for 5 minutes stops;
 * `GET /api/mockup/:name/export/:id/pictures` answers the pictures of every
 * page, and `GET /api/mockup/:name/export/:id/pages/:page` the full image of
 * one page's picture.
 * `POST /api/mockup/:name/export/:id/sent` says the customer file of a
 * drawing was saved: it marks the drawn version sent with
 * its pictures, stamps sent the replies the file holds that the drawing named
 * and the questions it holds, and writes down the number each question shows.
 * A reply, a question or a version no saved file holds stays for the next one.
 */
export function registerMockupExportRoute(
  mockupsDir: string,
  ahead: DrawingAhead,
) {
  class MockupExportController extends Controller(
    MOCKUP_API,
    MockupOwnerController,
  ) {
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
        await startDrawing(
          { name, mockupsDir, origin: dashboardOrigin(), ...options.data },
          ahead,
        ),
      );
    }

    @Get(":name/export/:id/pictures")
    async pictures(
      @Parameter("name") rawName: string,
      @Parameter("id") id: string,
    ): Promise<ExportPicturesAnswer> {
      await this.assertOwner();
      const pictures = exportJobs.pictures(nameOf(rawName), id);
      if (pictures === undefined) throw notFound("export");
      return {
        pages: Object.fromEntries(pictures.pages),
        images: Object.fromEntries(
          [...pictures.images].map(([digest, { bytes, type }]) => [
            digest,
            `data:${type};base64,${bytes.toString("base64")}`,
          ]),
        ),
      };
    }

    @Get(":name/export/:id/pages/:page")
    async picture(
      @Parameter("name") rawName: string,
      @Parameter("id") id: string,
      @Parameter("page") page: string,
    ): Promise<void> {
      await this.assertOwner();
      const pictures = exportJobs.pictures(nameOf(rawName), id);
      const full = pictures?.pages.get(page)?.full;
      const image = full && pictures.images.get(full);
      if (!image) throw notFound("page");
      const { response } = this.requestContext;
      response.addHeader("Content-Length", String(image.bytes.length));
      response.getWriteStream(image.type).end(image.bytes);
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
  }
  return MockupExportController;
}
