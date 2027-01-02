import { Controller, Parameter, Post, Put } from "@antelopejs/interface-api";
import { GetModel } from "@antelopejs/interface-database-decorators";
import { UserModel } from "@antelopejs/interface-dms/auth/db";
import { z } from "zod";
import {
  holdsPermission,
  type PermissionHolder,
} from "../../implementations/dms/page";
import { loadTokenSession } from "../../implementations/dms-auth/services";
import {
  attachSessionFeed,
  detachSessionFeed,
  feedRequestSchema,
  feedTargetOf,
  getSessionInfo,
  requestSessionId,
} from "../../realtime";
import { nameOf, notFound } from "../refusals";
import { cursorPlaceSchema } from "./live-board";
import type { LiveStudio } from "./live";
import { readStagingFile } from "./reader";
import { STUDIO_PERMISSION_ID, StudioMemberController } from "./routes";

/**
 * Where the staging Studio's live routes live: under `/api/realtime`, so a
 * balancer that sends a browser's realtime requests to the server holding
 * its stream sends these there too.
 */
export const STUDIO_LIVE_API = "/api/realtime/studio";

/** The body of `POST /api/realtime/studio/:name/feed`: the feed, and the version the tab shows. */
const followBodySchema = feedRequestSchema
  .extend({ version: z.number().int().positive() })
  .strict();

/** Who follows a mockup live, as their feed checks again that they may: the member, the sign-in their tab's session was opened with, and their workspace. */
interface StudioAccess extends Omit<PermissionHolder, "user"> {
  me: string;
  signIn?: string;
}

/** Whether the member is still signed in with the sign-in their session was opened with, and still holds the permission to see and comment the mockups. */
async function holdsStudio({
  me,
  signIn,
  ...holder
}: StudioAccess): Promise<boolean> {
  const [user, session] = await Promise.all([
    GetModel(UserModel).get(me),
    signIn === undefined ? undefined : loadTokenSession(signIn),
  ]);
  if (!user || (signIn !== undefined && session?.userId !== me)) return false;
  return holdsPermission({ ...holder, user }, STUDIO_PERMISSION_ID);
}

/** The answer of a live route: whether the tab follows the mockup on this server. */
interface LiveAck {
  ok: boolean;
}

/**
 * The staging Studio's live routes: `POST /api/realtime/studio/:name/feed`
 * attaches a feed to the caller's tab session, which sends the cursors of
 * the other members of their workspace on the version the tab shows, and
 * what those members write, as a reload reads it, and
 * `PUT /api/realtime/studio/:name/cursor` passes on where the caller points.
 * Each refuses a caller who does not hold {@link STUDIO_PERMISSION_ID}, and
 * answers `ok: false` for a session that is not the caller's, in another
 * workspace, or on another server.
 */
export function registerLiveRoutes(live: LiveStudio, mockupsDir: string) {
  class StudioLiveController extends Controller(
    STUDIO_LIVE_API,
    StudioMemberController,
  ) {
    /** The caller's tab session the request names, in the caller's workspace, if this server holds it. */
    sessionOf(tenant: string, me: string): string | undefined {
      const sessionId = requestSessionId(this.requestContext);
      const info = sessionId ? getSessionInfo(sessionId) : undefined;
      return info?.user?._id === me && info.tenantId === tenant
        ? sessionId
        : undefined;
    }

    @Post(":name/feed")
    async follow(@Parameter("name") rawName: string): Promise<LiveAck> {
      const { tenant, me } = await this.reader();
      const name = nameOf(rawName);
      const { feed, version } = await this.body(followBodySchema);
      const target = this.sessionOf(tenant, me)
        ? feedTargetOf(this.requestContext, feed, me)
        : undefined;
      if (!target) return { ok: false };
      if (!(await readStagingFile(mockupsDir, name))) throw notFound("mockup");
      const { user, roleModel, memberModel } = this;
      const access: StudioAccess = {
        me,
        tenantId: tenant,
        roleModel,
        memberModel,
        signIn: getSessionInfo(target.sessionId)?.signInSessionId,
      };
      let leave: (() => void) | undefined;
      if (!attachSessionFeed(target.sessionId, feed, () => leave?.())) {
        return { ok: false };
      }
      leave = live.join({
        sessionId: target.sessionId,
        name,
        tenant,
        user: me,
        displayName: user && user.name !== user.email ? user.name : "",
        version,
        send: target.send,
        end: () => detachSessionFeed(target.sessionId, feed),
        holdsAccess: () => holdsStudio(access),
      });
      return { ok: true };
    }

    @Put(":name/cursor")
    async cursor(@Parameter("name") rawName: string): Promise<LiveAck> {
      const { tenant, me } = await this.reader();
      const name = nameOf(rawName);
      const place = await this.body(cursorPlaceSchema);
      const sessionId = this.sessionOf(tenant, me);
      return {
        ok: sessionId !== undefined && live.move(sessionId, name, place),
      };
    }
  }
  return StudioLiveController;
}
