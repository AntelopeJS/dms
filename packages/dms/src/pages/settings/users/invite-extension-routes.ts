import type { RequestContext } from "@antelopejs/interface-api";
import { assert } from "@antelopejs/interface-api-util";
import {
  type DataControllerCallback,
  type DataControllerInstance,
  DefaultRoutes,
} from "@antelopejs/interface-data-api";
import {
  type Parameters,
  Validation,
} from "@antelopejs/interface-data-api/components";
import type { StoredRow } from "@antelopejs/interface-data-api/metadata";
import { GetModel } from "@antelopejs/interface-database-decorators";
import { InviteResolutionsModel } from "@antelopejs/interface-dms/db/internal/inviteResolutions.model";
import { type UserInvite, UserInviteModel } from "@antelopejs/interface-dms/db";
import {
  CollectInviteExtensionEdits,
  NotifyInviteExtensionUpdates,
  ReadInviteExtensionFields,
} from "@antelopejs/interface-dms/invite-extensions/internal/edit";
import { inMembershipEditTurn } from "@antelopejs/interface-dms/internal/member-add-turn";
import { getRequestTenantId } from "@antelopejs/interface-dms/request-tenant";
import { TableViewRoutes } from "@antelopejs/interface-dms/base";
import { changeTenantMembers } from "@antelopejs/interface-dms/tenant-members";

const HTTP_NOT_FOUND = 404;
const HTTP_CONFLICT = 409;

/**
 * The invitation about to be edited. One with a decision already taken is
 * delivered from the snapshot that decision holds, so an edit landing now
 * would be silently lost.
 */
async function loadPendingInvite(
  tenantId: string,
  inviteId: string,
): Promise<UserInvite> {
  const invite = await GetModel(UserInviteModel, tenantId).get(inviteId);
  assert(invite, HTTP_NOT_FOUND, "$page.settings.invites.error.not_found");
  const resolution = await GetModel(
    InviteResolutionsModel,
    tenantId,
  ).getForInvite(tenantId, inviteId);
  assert(!resolution, HTTP_CONFLICT, "$page.settings.invites.error.resolved");
  return invite;
}

/** Whether the row read answered a row, not an empty answer. */
function isRow(
  answer: Awaited<ReturnType<typeof TableViewRoutes.Get.func>> | undefined,
): answer is StoredRow {
  return typeof answer === "object" && answer !== null;
}

/** The invitation's row, with its extension payloads as edit-form values. */
export const inviteGetRoute: DataControllerCallback = {
  ...TableViewRoutes.Get,
  func: async function (
    this: DataControllerInstance,
    ...args: globalThis.Parameters<typeof TableViewRoutes.Get.func>
  ) {
    const [ctx, params] = args;
    const row = await TableViewRoutes.Get.func.apply(this, args);
    const invite = await GetModel(UserInviteModel, getRequestTenantId(ctx)).get(
      String(params.id),
    );
    assert(isRow(row), 500, "The invitation route answered no row.");
    return {
      ...row,
      ...ReadInviteExtensionFields(invite?.extensions),
    };
  },
};

/**
 * Edit a pending invitation: `writeRow` stores its own columns, then the
 * extension payloads the form changed are stored over the old ones and their
 * extensions told. The payloads are validated before anything is written, so a
 * refused one leaves the invitation untouched.
 */
async function editAdmittedPendingInvite(
  tenantId: string,
  inviteId: string,
  body: Validation.RequestBody,
  writeRow: () => Promise<void>,
): Promise<void> {
  const { invite, edits } = await inMembershipEditTurn(
    tenantId,
    async () => {
      const pending = await loadPendingInvite(tenantId, inviteId);
      return {
        invite: pending,
        edits: CollectInviteExtensionEdits(body, pending.extensions),
      };
    },
    async (read) => {
      await writeRow();
      if (Object.keys(read.edits).length > 0)
        await GetModel(UserInviteModel, tenantId).update(inviteId, {
          extensions: { ...read.invite.extensions, ...read.edits },
        });
      return read;
    },
  );
  await NotifyInviteExtensionUpdates(invite.extensions, edits, {
    tenantId,
    email: invite.email,
    inviteId,
  });
}

const editInviteWithExtensions = {
  ...DefaultRoutes.Edit,
  func: function (
    this: DataControllerInstance,
    ctx: RequestContext,
    params: Parameters.EditParameters,
    body: Validation.WrittenBody,
  ) {
    return editAdmittedPendingInvite(
      getRequestTenantId(ctx),
      String(params.id),
      Validation.ParseBody(body),
      async () => {
        await DefaultRoutes.Edit.func.call(this, ctx, params, body);
      },
    );
  },
};

const guardedInviteEditRoute = TableViewRoutes.EditWith(
  editInviteWithExtensions,
);

export const inviteEditRoute: DataControllerCallback = {
  ...guardedInviteEditRoute,
  func(...args: globalThis.Parameters<typeof guardedInviteEditRoute.func>) {
    return changeTenantMembers(getRequestTenantId(args[0]), async () => ({
      changes: [],
      write: async () => guardedInviteEditRoute.func.apply(this, args),
    }));
  },
};
