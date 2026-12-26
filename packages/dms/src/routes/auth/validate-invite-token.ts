import { GetModel } from "@antelopejs/interface-database-decorators";
import { UserModel } from "@antelopejs/interface-dms/auth/db";
import { getAuthConfig } from "../../config";
import { authSchema } from "../../validation";
import { resolveValidInvite } from "./invite";

/** How the reader of an invitation link joins. */
export interface InviteLinkAnswer {
  /** `login`: with the account they have. `signup`: with a new one. */
  joinBy: "login" | "signup";
  /** Whether an account has the address, told only to who reads its mailbox. */
  hasAccount?: boolean;
}

/**
 * Check an invitation link before its form is filled: the same check the
 * signup runs, so the page refuses exactly what the signup would. The answer
 * for a link that was not emailed says nothing about the address, because its
 * reader may be the person who sent the invitation.
 */
export async function validateInviteToken(
  body: ReturnType<typeof authSchema.validateInviteToken.parse>,
): Promise<InviteLinkAnswer> {
  const { token, email } = body;
  const { invite } = await resolveValidInvite(token, email);
  if (!invite.isLinkEmailed) {
    return {
      joinBy: getAuthConfig().requireInviteAcceptance ? "login" : "signup",
    };
  }
  const account = await GetModel(UserModel).getByEmail(invite.email);
  const hasAccount = account?.isValidated === true;
  return { joinBy: hasAccount ? "login" : "signup", hasAccount };
}
