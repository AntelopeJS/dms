import {
  Context,
  Controller,
  type RequestContext,
} from "@antelopejs/interface-api";
import { assert } from "@antelopejs/interface-api-util";
import { Logging } from "@antelopejs/interface-core/logging";
import { GetModel } from "@antelopejs/interface-database-decorators";
import { IfAuthUser } from "@antelopejs/interface-dms/auth";
import {
  SessionModel,
  type User,
  UserModel,
} from "@antelopejs/interface-dms/auth/db";
import { RoleModel, TenantMemberModel } from "@antelopejs/interface-dms/db";
import { getRequestTenantId } from "@antelopejs/interface-dms/request-tenant";
import { TenantScopedModel } from "@antelopejs/interface-dms/tenant-scoped-model";
import {
  assertPlatformOwner,
  isPlatformOwner,
} from "../implementations/dms/page";
import { internal as auth } from "../implementations/dms-auth";
import { AgentConnectionModel } from "../db/models";
import { MOCKUP_API } from "./fixtures";
import type { Who } from "./presence";

const HTTP_UNAUTHORIZED = 401;
const ACCESS_CHECK_MS = 20_000;
const BEARER_SCHEME = /^Bearer\s+/i;

type SignIn = NonNullable<ReturnType<typeof auth.IfAuthUserAuthenticator>>;

/** Whether the session or the agent connection a token was signed for still exists. */
async function isSignedIn({ id, sessionId }: SignIn): Promise<boolean> {
  const session = await GetModel(SessionModel).get(sessionId);
  if (session) return session.userId === id;
  const connection = await GetModel(AgentConnectionModel).get(sessionId);
  return connection?.userId === id && connection.expiresAt > new Date();
}

/** Whether the caller of `route` still is the platform owner, signed in with `signIn`. */
async function hasAccess(
  {
    requestContext,
    memberModel,
    roleModel,
    user: caller,
  }: Parameters<typeof assertPlatformOwner>[0],
  signIn: SignIn | undefined,
): Promise<boolean> {
  const user = caller && (await GetModel(UserModel).get(caller._id));
  if (!user) return false;
  if (signIn && !(await isSignedIn(signIn))) return false;
  const tenantId = getRequestTenantId(requestContext);
  return isPlatformOwner(user, memberModel, roleModel, tenantId);
}

/**
 * The parent of every `/api/mockup` controller: it holds what
 * {@link assertPlatformOwner} reads, and each handler calls
 * {@link MockupOwnerController.assertOwner} before anything else.
 */
export class MockupOwnerController extends Controller(MOCKUP_API) {
  @Context()
  declare requestContext: RequestContext;

  @TenantScopedModel(RoleModel)
  declare roleModel: RoleModel;

  @TenantScopedModel(TenantMemberModel)
  declare memberModel: TenantMemberModel;

  @IfAuthUser()
  declare user: User | undefined;

  /** Refuses a caller who is not the platform owner: 401 signed out, 403 otherwise. */
  assertOwner(): Promise<void> {
    return assertPlatformOwner(this);
  }

  /** The platform owner calling, once {@link assertOwner} accepted them: the user a viewer of a mockup is, and the name the other viewers see. */
  async owner(): Promise<Who> {
    await this.assertOwner();
    const { user } = this;
    assert(
      user,
      HTTP_UNAUTHORIZED,
      "$dms.refusals.auth.authentication_required",
    );
    return { userId: user._id, name: user.name || user.email };
  }

  /**
   * Checks every 20 s, until the returned function is called, that the caller
   * a stream or a feed was opened for still is the platform owner and signed
   * in, and calls `lost` when they no longer are. An access token that expired
   * since is no loss: the sign-in it came from is what counts. A check that
   * fails is logged, and the next one decides.
   */
  watchAccess(lost: () => void): () => void {
    const { authorization } = this.requestContext.rawRequest.headers;
    const token = authorization?.replace(BEARER_SCHEME, "");
    const signIn = auth.IfAuthUserAuthenticator(token);
    const timer = setInterval(() => {
      hasAccess(this, signIn)
        .then((kept) => {
          if (!kept) lost();
        })
        .catch((error: unknown) =>
          Logging.Warn(
            "[DMS] a mockup stream's access could not be checked",
            error,
          ),
        );
    }, ACCESS_CHECK_MS);
    return () => clearInterval(timer);
  }
}
