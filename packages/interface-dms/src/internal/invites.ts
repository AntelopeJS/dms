import { Logging } from "@antelopejs/interface-core/logging";
import { GetModel } from "@antelopejs/interface-database-decorators";
import { sendAdminInviteEmail } from "../auth";
import { TenantMemberModel, TenantModel } from "../db";
import type { InviteExtensionPayloads } from "../invite-extensions";
import { DeliverInviteExtensions } from "../invite-extensions/internal/delivery";
import type { InviteEmailDelivery } from "../invites";
import { inviteeDisplayName } from "../invitee-display-name";

async function tenantName(tenantId: string): Promise<string | undefined> {
  const tenant = await GetModel(TenantModel).get(tenantId);
  return tenant?.name || undefined;
}

/**
 * A pending tenant invitation, as its email needs it.
 *
 * @internal
 */
export interface TenantInviteEmail {
  tenantId: string;
  email: string;
  token: string;
  firstname?: string | null;
  lastname?: string | null;
  language?: string;
  /** Who sends the invitation. */
  inviterName?: string;
}

/**
 * Send a tenant invitation's email, naming the workspace and the inviter and
 * written in the invitation's language.
 *
 * @internal
 */
export async function sendTenantInviteEmail(
  invite: TenantInviteEmail,
): Promise<void> {
  await sendAdminInviteEmail(
    invite.email,
    invite.token,
    inviteeDisplayName(invite.firstname, invite.lastname),
    {
      workspaceName: await tenantName(invite.tenantId),
      inviterName: invite.inviterName,
      language: invite.language,
    },
  );
}

/**
 * {@link sendTenantInviteEmail}, reporting the outcome instead of throwing.
 * The failure is logged with its details; the caller only learns that the
 * email did not leave, which is what it may show the inviter.
 *
 * @internal
 */
export async function deliverTenantInviteEmail(
  invite: TenantInviteEmail,
): Promise<InviteEmailDelivery> {
  try {
    await sendTenantInviteEmail(invite);
    return "sent";
  } catch (error) {
    Logging.Error(
      `[DMS] invite email to "${invite.email}" could not be sent:`,
      error,
    );
    return "failed";
  }
}

/**
 * Delivers the invite extensions of an account added at once.
 *
 * The membership is already granted when this runs, so a failure here is
 * reported and swallowed: surfacing it would tell the admin the invitation
 * failed for a user who is in fact a member of the tenant.
 *
 * @internal
 */
export async function deliverToExistingMember(
  tenantId: string,
  email: string,
  userId: string,
  extensions: InviteExtensionPayloads | undefined,
): Promise<void> {
  if (!extensions) return;
  try {
    const member = await GetModel(TenantMemberModel, tenantId).getByUser(
      userId,
    );
    if (!member) {
      throw new Error(`no tenant member row for the account added as ${email}`);
    }
    await DeliverInviteExtensions(extensions, member, { tenantId, email });
  } catch (error) {
    Logging.Error(
      `[dms] invite extensions for "${email}" could not be delivered on direct add:`,
      error,
    );
  }
}
