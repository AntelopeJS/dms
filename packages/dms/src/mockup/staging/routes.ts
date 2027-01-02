import {
  Context,
  Controller,
  Delete,
  Get,
  HTTPResult,
  Parameter,
  Put,
  ReadBody,
  type RequestContext,
} from "@antelopejs/interface-api";
import type { z } from "zod";
import { IfAuthUser } from "@antelopejs/interface-dms/auth";
import { getRequestTenantId } from "@antelopejs/interface-dms/request-tenant";
import type { User } from "@antelopejs/interface-dms/auth/db";
import { RoleModel, TenantMemberModel } from "@antelopejs/interface-dms/db";
import { TenantScopedModel } from "@antelopejs/interface-dms/tenant-scoped-model";
import { assertPermission } from "../../implementations/dms/page";
import {
  answerBodySchema,
  commentBodySchema,
  commentCount,
  deleteComment,
  feedbackIdSchema,
  feedbackOf,
  type FeedbackRefusal,
  type FeedbackView,
  replyBodySchema,
  rowsOf,
  type StagingContext,
  writeAnswer,
  writeComment,
  writeReply,
} from "./feedback";
import { parsed } from "../design-routes";
import { HTTP_CONFLICT, nameOf, notFound, seqOf } from "../refusals";
import type { MockupName } from "../model";
import {
  listStagingFiles,
  readStagingFile,
  readStagingPicture,
  readStagingVersion,
  type StagingFile,
  type StagingVersionView,
} from "./reader";
import { pictureDigestSchema } from "../history-views";
import { tellLive } from "./live";

/** Where the staging Studio's routes live, apart from the development Studio's `/api/mockup`. */
export const STUDIO_STAGING_API = "/api/studio";

/** The permission a role holds to see the mockups on the staging and comment on them. */
export const STUDIO_PERMISSION_ID = "studio";

/** A mockup on the staging, as its list shows it. */
export interface StagingSummary {
  name: MockupName;
  title: string;
  pages: number;
  /** The number of the version it shows. */
  version: number;
  /** The comments the members wrote on it. */
  comments: number;
  /** The small picture of its first page, by its digest. */
  image?: string;
}

/** What `GET /api/studio/:name` answers: what the staging shows of the mockup, and what the members wrote on it. */
export interface StagingMockup {
  file: StagingFile;
  feedback: FeedbackView[];
}

/** A question's id, as its file names it: a positive whole number, such as the time it was asked in milliseconds. */
const QUESTION_ID = /^[1-9]\d{0,15}$/;

/** The mockups of `mockupsDir` the staging shows, as their list shows them to the workspace `tenant`. */
async function summariesOf(
  mockupsDir: string,
  tenant: string,
): Promise<StagingSummary[]> {
  const files = await listStagingFiles(mockupsDir);
  return Promise.all(
    files.map(async (file) => ({
      name: file.mockup,
      title: file.title,
      pages: file.pages.length,
      version: file.version,
      comments: await commentCount(tenant, file.mockup),
      ...(file.pages[0]?.picture && {
        image: file.pages[0].picture.thumbnail,
      }),
    })),
  );
}

/** The most a write's body holds: an answer at its longest, each character four bytes, and room to spare. */
const BODY_LIMIT = 64 * 1024;

/** What the staging shows of `name` to the workspace `tenant`, with every row its members wrote on it. */
async function workspaceRead(
  mockupsDir: string,
  name: MockupName,
  tenant: string,
) {
  const rows = await rowsOf(tenant, name);
  const read = await readStagingFile(mockupsDir, name, { tenant, rows });
  return read && { ...read, rows };
}

/** The answer of a refused write: a 409 once the member wrote all they may, else a 404 naming what is missing. */
function refused(refusal: FeedbackRefusal): HTTPResult {
  return refusal === "full"
    ? new HTTPResult(HTTP_CONFLICT, {
        message: "$dms.refusals.mockup.feedback_full",
      })
    : notFound(refusal);
}

/** Answers `image`, which its digest names for good, so the browser keeps it. */
function writeImage(
  { response }: RequestContext,
  image: { bytes: Buffer; type: string },
): void {
  response.addHeader("Content-Length", String(image.bytes.length));
  response.addHeader("Cache-Control", "private, max-age=31536000, immutable");
  response.getWriteStream(image.type).end(image.bytes);
}

/** The id of a comment or a reply as the route names it, or a 404. */
function feedbackId(raw: string): string {
  const id = feedbackIdSchema.safeParse(raw);
  if (!id.success) throw notFound("annotation");
  return id.data;
}

/**
 * The parent of the staging Studio's controllers: it holds what
 * {@link assertPermission} reads, and each handler calls
 * {@link StudioMemberController.reader} before anything else.
 */
export class StudioMemberController extends Controller(STUDIO_STAGING_API) {
  @Context()
  declare requestContext: RequestContext;

  @TenantScopedModel(RoleModel)
  declare roleModel: RoleModel;

  @TenantScopedModel(TenantMemberModel)
  declare memberModel: TenantMemberModel;

  @IfAuthUser()
  declare user: User | undefined;

  /** The caller and their workspace, once they hold the permission. */
  async reader(): Promise<{ tenant: string; me: string }> {
    await assertPermission(this, STUDIO_PERMISSION_ID);
    return {
      tenant: getRequestTenantId(this.requestContext),
      me: this.user?._id ?? "",
    };
  }

  /** The request's body as `schema` reads it, read only once the caller holds the permission. */
  async body<Value>(schema: z.ZodType<Value>): Promise<Value> {
    return parsed(schema, await ReadBody(this.requestContext, BODY_LIMIT));
  }
}

/**
 * The staging Studio's routes, which read the mockups' files through
 * {@link readStagingFile} and write nothing but the members' comments,
 * replies and answers, in the database: `GET /api/studio` lists the mockups
 * with a version drawn whole, `GET /api/studio/:name` answers what the
 * staging shows of one and what the members wrote on it,
 * `GET /api/studio/:name/versions/:number` what it shows of an older
 * version, `GET /api/studio/:name/images/:digest` a picture it shows,
 * `PUT` and `DELETE /api/studio/:name/comments/:id` write and delete the
 * caller's comment, `PUT /api/studio/:name/replies/:id` their reply on a
 * conversation and `PUT /api/studio/:name/answers/:question` their answer to
 * a question. Each refuses a caller who does not hold
 * {@link STUDIO_PERMISSION_ID}, and each write tells the members of the
 * caller's workspace who follow the mockup live.
 */
export function registerStagingRoutes(mockupsDir: string) {
  class StudioStagingController extends Controller(
    STUDIO_STAGING_API,
    StudioMemberController,
  ) {
    async mockupOf(rawName: string): Promise<StagingContext> {
      const { tenant, me } = await this.reader();
      const name = nameOf(rawName);
      const read = await workspaceRead(mockupsDir, name, tenant);
      if (!read) throw notFound("mockup");
      return { tenant, me, name, ...read };
    }

    @Get("/")
    async list(): Promise<{ mockups: StagingSummary[] }> {
      const { tenant } = await this.reader();
      return { mockups: await summariesOf(mockupsDir, tenant) };
    }

    @Get(":name")
    async read(@Parameter("name") rawName: string): Promise<StagingMockup> {
      const context = await this.mockupOf(rawName);
      return { file: context.file, feedback: await feedbackOf(context) };
    }

    @Get(":name/versions/:number")
    async version(
      @Parameter("name") rawName: string,
      @Parameter("number") rawNumber: string,
    ): Promise<{ version: StagingVersionView }> {
      await this.reader();
      const name = nameOf(rawName);
      const number = seqOf(rawNumber);
      const version = await readStagingVersion(mockupsDir, name, number);
      if (!version) throw notFound("version");
      return { version };
    }

    @Get(":name/images/:digest")
    async image(
      @Parameter("name") rawName: string,
      @Parameter("digest") rawDigest: string,
    ): Promise<void> {
      await this.reader();
      const name = nameOf(rawName);
      const digest = pictureDigestSchema.safeParse(rawDigest);
      const image =
        digest.success &&
        (await readStagingPicture(mockupsDir, name, digest.data));
      if (!image) throw notFound("capture");
      writeImage(this.requestContext, image);
    }

    @Put(":name/comments/:id")
    async comment(
      @Parameter("name") rawName: string,
      @Parameter("id") rawId: string,
    ): Promise<FeedbackView> {
      const context = await this.mockupOf(rawName);
      const written = await writeComment(
        context,
        feedbackId(rawId),
        await this.body(commentBodySchema),
      );
      if (!written.ok) throw refused(written.refusal);
      tellLive(context);
      return written.value;
    }

    @Delete(":name/comments/:id")
    async uncomment(
      @Parameter("name") rawName: string,
      @Parameter("id") rawId: string,
    ): Promise<{ id: string }> {
      const context = await this.mockupOf(rawName);
      const id = feedbackId(rawId);
      if (!(await deleteComment(context, id))) throw notFound("annotation");
      tellLive(context);
      return { id };
    }

    @Put(":name/replies/:id")
    async reply(
      @Parameter("name") rawName: string,
      @Parameter("id") rawId: string,
    ): Promise<{ reply?: FeedbackView }> {
      const context = await this.mockupOf(rawName);
      const written = await writeReply(
        context,
        feedbackId(rawId),
        await this.body(replyBodySchema),
      );
      if (!written.ok) throw refused(written.refusal);
      tellLive(context);
      return written.value ? { reply: written.value } : {};
    }

    @Put(":name/answers/:question")
    async answer(
      @Parameter("name") rawName: string,
      @Parameter("question") rawQuestion: string,
    ): Promise<{ answer?: FeedbackView }> {
      const context = await this.mockupOf(rawName);
      const question = Number(rawQuestion);
      if (!QUESTION_ID.test(rawQuestion) || !Number.isSafeInteger(question)) {
        throw notFound("question");
      }
      const written = await writeAnswer(
        context,
        question,
        await this.body(answerBodySchema),
      );
      if (!written.ok) throw refused(written.refusal);
      tellLive(context);
      return written.value ? { answer: written.value } : {};
    }
  }
  return StudioStagingController;
}
