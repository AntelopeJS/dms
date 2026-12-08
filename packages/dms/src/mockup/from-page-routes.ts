import {
  Controller,
  HTTPResult,
  JSONBody,
  Post,
} from "@antelopejs/interface-api";
import { z } from "zod";
import { syncFromBuild } from "./built-sync";
import { MOCKUP_API } from "./fixtures";
import {
  BUILDER_PAGES,
  type EditAsMockupAnswer,
  type EditAsMockupOptions,
  editPageAsMockup,
  type LivePages,
} from "./live-page";
import { mockupNameSchema, pageIdSchema } from "./model";
import { MockupOwnerController } from "./owner-controller";
import { type ViewerId, viewerIdSchema } from "./presence";
import type { PresenceBoard } from "./presence-board";

const HTTP_BAD_REQUEST = 400;
const HTTP_NOT_FOUND = 404;
const HTTP_CONFLICT = 409;
const HTTP_UNPROCESSABLE = 422;

type Failure = Extract<EditAsMockupAnswer, { ok: false }>;

const FAILURE_STATUS: Readonly<Record<Failure["error"], number>> = {
  not_found: HTTP_NOT_FOUND,
  unreadable: HTTP_UNPROCESSABLE,
  conflict: HTTP_CONFLICT,
  invalid: HTTP_UNPROCESSABLE,
};

const replacing = {
  replace: z.boolean().optional(),
  /** The digest of the mockup's spec the client read: a replace needs it. */
  digest: z.string().optional(),
  /** Converts into the page of this mockup linked to the live page, never another mockup. */
  mockup: mockupNameSchema.optional(),
  /** The viewer converting, whose own lock does not refuse the replace. */
  viewer: viewerIdSchema.optional(),
};

const fromPageBodySchema = z
  .union([
    z.object({ path: z.string().min(1), ...replacing }).strict(),
    z.object({ pageRef: z.string().min(1), ...replacing }).strict(),
  ])
  .refine((body) => body.replace !== true || body.digest !== undefined, {
    message: "a replace sends the digest of the spec it replaces",
  });

const syncFromBuildBodySchema = z
  .object({
    mockup: mockupNameSchema,
    page: pageIdSchema,
    /** The viewer syncing, whose own lock does not refuse the sync. */
    viewer: viewerIdSchema.optional(),
  })
  .strict();

/** The refusals of a write by `viewer`, a session of `userId`: the blocks another viewer holds. */
function refusalsOf(
  presence: PresenceBoard,
  viewer: ViewerId | undefined,
  userId: string,
): NonNullable<EditAsMockupOptions["refusals"]> {
  return (held, current, next) =>
    presence.refusals(
      held,
      viewer && presence.viewerOf(held, viewer, userId) ? viewer : undefined,
      current,
      next,
    );
}

/**
 * `POST /api/mockup/from-page`: converts a live page into a mockup, or opens
 * the one it has (see {@link editPageAsMockup}). The dashboard sends the
 * path it shows (`{ path }`); a tool may send a builder ref (`{ pageRef }`).
 * Development only, and platform owners only, like the rest of the mockup API.
 * A replace never overwrites a block another viewer holds, as `PUT /spec`
 * would not: it answers 409 with the blocks held. The caller's own locks, as
 * the viewer it names, do not refuse it. `readsBuild` is false while the
 * builder is off: Sync from build then refuses every page.
 */
export function registerFromPageRoute(
  mockupsDir: string,
  presence: PresenceBoard,
  pages: LivePages = BUILDER_PAGES,
  readsBuild = true,
) {
  class MockupFromPageController extends Controller(
    MOCKUP_API,
    MockupOwnerController,
  ) {
    @Post("from-page")
    async fromPage(@JSONBody() body: unknown): Promise<EditAsMockupAnswer> {
      const owner = await this.owner();
      const parsed = fromPageBodySchema.safeParse(body);
      if (!parsed.success) {
        throw new HTTPResult(HTTP_BAD_REQUEST, {
          message: parsed.error.message,
        });
      }
      const { replace, digest, mockup, viewer, ...target } = parsed.data;
      const answer = await editPageAsMockup(
        mockupsDir,
        target,
        {
          replace,
          digest,
          mockup,
          refusals: refusalsOf(presence, viewer, owner.userId),
        },
        pages,
      );
      if (!answer.ok)
        throw new HTTPResult(FAILURE_STATUS[answer.error], answer);
      return answer;
    }

    /**
     * `POST /api/mockup/sync-from-build`: overwrites the page `page` of
     * `mockup` with the built page it copies or extends (see
     * {@link syncFromBuild}), answering where to open it. A block another
     * viewer holds refuses it with 409, as a replace does.
     */
    @Post("sync-from-build")
    async syncFromBuildPage(
      @JSONBody() body: unknown,
    ): Promise<{ url: string }> {
      const owner = await this.owner();
      const parsed = syncFromBuildBodySchema.safeParse(body);
      if (!parsed.success) {
        throw new HTTPResult(HTTP_BAD_REQUEST, {
          message: parsed.error.message,
        });
      }
      const { mockup, page, viewer } = parsed.data;
      const answer = await syncFromBuild(
        mockupsDir,
        mockup,
        page,
        readsBuild ? pages : undefined,
        refusalsOf(presence, viewer, owner.userId),
      );
      if (!answer.ok) {
        throw new HTTPResult(FAILURE_STATUS[answer.error], answer);
      }
      return { url: answer.url };
    }
  }
  return MockupFromPageController;
}
