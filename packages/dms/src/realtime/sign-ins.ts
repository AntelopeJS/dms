import { fireAndForget } from "@antelopejs/interface-dms/utils/fire-and-forget";
import { getRealtimeBroker } from "./current";
import { buildSignInTopic } from "./registry";

const SIGN_INS_ENDED_EVENT_TYPE = "sign-ins-ended";

/**
 * Has every instance check the user's open streams now, and end those whose
 * sign-in session is gone. Call it once the sessions are deleted.
 */
export function announceSignInsEnded(userId: string): void {
  fireAndForget(
    getRealtimeBroker().publish({
      topic: buildSignInTopic(userId),
      type: SIGN_INS_ENDED_EVENT_TYPE,
      ts: Date.now(),
    }),
    "sign-out announcement",
  );
}
