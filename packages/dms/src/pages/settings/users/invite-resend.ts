import { assert } from "@antelopejs/interface-api-util";
import type { UserInvite } from "@antelopejs/interface-dms/db";
import { loadInviteForAction } from "@antelopejs/interface-dms/invite-resolution";
import {
  inviteeDisplayName,
  type InviteEmailDelivery,
  reissueUserInvite,
} from "@antelopejs/interface-dms/invites";
import { deliverTenantInviteEmail } from "@antelopejs/interface-dms/internal/invites";
import { inMembershipEditTurn } from "@antelopejs/interface-dms/internal/member-add-turn";
import { getClientBaseUrl } from "../../../config";
import { buildAdminInviteSignupLink } from "../../../utils";
import { takeInviteEmail, TOO_MANY_INVITE_EMAILS } from "./invite-email-limit";

/**
 * How an invitation's email went, as an invite route answers it. `warning` is
 * an i18n key the frontend shows in place of the success message, so the
 * inviter learns the email did not leave; the reason stays in the server log.
 */
export interface InviteEmailOutcome {
  emailDelivery: InviteEmailDelivery;
  warning?: string;
}

const HTTP_NOT_FOUND = 404;
const HTTP_GONE = 410;
const HTTP_TOO_MANY_REQUESTS = 429;
const INVITE_NOT_FOUND = "$page.settings.invites.error.not_found";

export const INVITE_RESEND_EMAIL_FAILED_WARNING =
  "$page.settings.invites.action.resend_email_failed";

/** Who resends an invitation: named in its email, recorded as its inviter. */
export interface InviteResender {
  name?: string;
  userId?: string;
  /** Id of the permission that lets them resend it. */
  permissionId?: string;
}

/** A pending invitation's signup link, for the inviter to share by hand. */
export interface InviteLinkResponse {
  url: string;
}

export async function loadPendingInvite(
  tenantId: string,
  inviteId: string,
): Promise<UserInvite> {
  const invite = await loadInviteForAction(tenantId, inviteId);
  assert(invite, HTTP_NOT_FOUND, INVITE_NOT_FOUND);
  return invite;
}

interface ReissueOptions {
  callerEmailsLink?: boolean;
  /** Throws to refuse the invitation as stored. */
  check: (invite: UserInvite) => void;
}

/** Reissues the invitation as stored: no edit lands between its read and its replacement. */
function reissuePendingInvite(
  tenantId: string,
  inviteId: string,
  inviter: InviteResender | undefined,
  { callerEmailsLink, check }: ReissueOptions,
): Promise<{ invite: UserInvite; token: string }> {
  return inMembershipEditTurn(
    tenantId,
    async () => {
      const invite = await loadPendingInvite(tenantId, inviteId);
      check(invite);
      return invite;
    },
    async (invite) => {
      const { token } = await reissueUserInvite(
        tenantId,
        invite,
        inviter?.userId,
        { callerEmailsLink, senderPermission: inviter?.permissionId },
      );
      return { invite, token };
    },
  );
}

/**
 * Reissues a pending invitation with a fresh token and emails the new link,
 * waiting for the email so the inviter learns when it did not leave. The
 * reissued invitation is kept either way.
 *
 * @throws HTTPResult 429, the earlier link untouched, past the invitation
 * emails a person may send in an hour
 */
export async function resendPendingInvite(
  tenantId: string,
  inviteId: string,
  inviter?: InviteResender,
): Promise<InviteEmailOutcome> {
  const { invite, token } = await reissuePendingInvite(
    tenantId,
    inviteId,
    inviter,
    {
      callerEmailsLink: true,
      check: ({ email }) =>
        assert(
          !inviter?.userId || takeInviteEmail(inviter.userId, email),
          HTTP_TOO_MANY_REQUESTS,
          TOO_MANY_INVITE_EMAILS,
        ),
    },
  );

  const emailDelivery = await deliverTenantInviteEmail({
    tenantId,
    email: invite.email,
    token,
    firstname: invite.firstname,
    lastname: invite.lastname,
    language: invite.language,
    inviterName: inviter?.name,
  });
  return emailDelivery === "sent"
    ? { emailDelivery }
    : { emailDelivery, warning: INVITE_RESEND_EMAIL_FAILED_WARNING };
}

/**
 * Reissues a pending invitation with a fresh token and answers its signup
 * link, without an email. Only the digest of a token is stored, so the link
 * an earlier email carried cannot be read back, and stops working. Whoever
 * copies the link may use it, so it does not prove the address.
 */
export async function copyInviteLink(
  tenantId: string,
  inviteId: string,
  inviter?: Omit<InviteResender, "name">,
): Promise<InviteLinkResponse> {
  const { invite, token } = await reissuePendingInvite(
    tenantId,
    inviteId,
    inviter,
    {
      check: ({ expiresAt }) =>
        assert(
          new Date(expiresAt) > new Date(),
          HTTP_GONE,
          "$page.settings.invites.error.expired",
        ),
    },
  );
  const url = buildAdminInviteSignupLink(getClientBaseUrl() ?? "", {
    email: invite.email,
    token,
    inviteeName: inviteeDisplayName(invite.firstname, invite.lastname),
    language: invite.language,
  });
  return { url };
}
