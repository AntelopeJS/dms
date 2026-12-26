import { getAuthConfig } from "../../../config";
import { AttemptLimiter } from "../../../utils";
import { MILLISECONDS_PER_HOUR } from "@antelopejs/interface-dms/utils/internal/time";

/** The refusal of an invitation whose email would pass a limit. */
export const TOO_MANY_INVITE_EMAILS =
  "$page.settings.members.invite.too_many_emails";

/** Invitation emails one person may send to one address within an hour. */
const EMAILS_PER_ADDRESS = 10;
const DEFAULT_EMAILS_PER_SENDER = 500;
const MAX_TRACKED_KEYS = 10_000;

const addresses = limiterOf(EMAILS_PER_ADDRESS);
let senders = {
  limit: DEFAULT_EMAILS_PER_SENDER,
  limiter: limiterOf(DEFAULT_EMAILS_PER_SENDER),
};

function limiterOf(limit: number): AttemptLimiter {
  return new AttemptLimiter(limit, MILLISECONDS_PER_HOUR, MAX_TRACKED_KEYS);
}

function sendersLimiter(): AttemptLimiter {
  const limit = getAuthConfig().inviteEmailsPerHour;
  const current = limit ?? DEFAULT_EMAILS_PER_SENDER;
  if (senders.limit !== current)
    senders = { limit: current, limiter: limiterOf(current) };
  return senders.limiter;
}

/**
 * Counts one invitation email of `senderId` to `email`, before it is sent.
 * Counted across workspaces, in memory and per process, like the sign-in tries.
 *
 * @returns Whether the email may leave
 */
export function takeInviteEmail(
  senderId: string,
  email: string,
  now = Date.now(),
): boolean {
  const sentByPerson = sendersLimiter();
  const recipient = `${senderId}:${email.toLowerCase()}`;
  if (
    sentByPerson.isBlocked(senderId, now) ||
    addresses.isBlocked(recipient, now)
  )
    return false;
  sentByPerson.take(senderId, now);
  addresses.take(recipient, now);
  return true;
}
