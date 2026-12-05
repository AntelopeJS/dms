import { strict as assert } from "node:assert";
import { HTTPResult } from "@antelopejs/interface-api";
import {
  Hook,
  RegisterHook,
  UnregisterHook,
} from "@antelopejs/interface-dms/hooks";
import { batchFailure, inviteMembers } from "../../pages/members";
import { memberInviteSchema } from "../../validation";
import { resetDatabase } from "../helpers/db";

const HTTP_PAYMENT_REQUIRED = 402;
const HTTP_CONFLICT = 409;
const SEATS_FULL = {
  message: "$test.seats_full",
  params: { seats: 3, plan: "team", trial: true },
};

/** The answer of an invite batch whose only address the hook refuses. */
async function batchRefusedBy(refusal: HTTPResult): Promise<HTTPResult> {
  const refuse = () => {
    throw refusal;
  };
  RegisterHook(Hook.INVITE_BEING_CREATED, refuse);
  try {
    const results = await inviteMembers(
      memberInviteSchema.parse({
        emails: ["ada@test.local"],
        roles: ["role-1"],
        language: "en",
        asTenantOwner: false,
      }),
      { tenantId: "invite-batch-tenant", userId: "sender", name: "Sender" },
      undefined,
    );
    return batchFailure(results);
  } finally {
    UnregisterHook(Hook.INVITE_BEING_CREATED, refuse);
  }
}

describe("[integration] an invite batch whose only address a hook refused", () => {
  beforeEach(resetDatabase);

  it("answers the refusal's key and params as a JSON body (fails on a batch that flattens them into a text body the error presenter reads as an unknown key, or drops a boolean param)", async () => {
    const failure = await batchRefusedBy(
      new HTTPResult(HTTP_PAYMENT_REQUIRED, SEATS_FULL),
    );

    assert.equal(failure.getStatus(), HTTP_CONFLICT);
    assert.equal(failure.getContentType(), "application/json");
    assert.deepEqual(JSON.parse(failure.getBody()), SEATS_FULL);
  });

  it("answers the generic failure for a body declared JSON that is not JSON (fails on a batch that throws out of the refusal it relays)", async () => {
    const failure = await batchRefusedBy(
      new HTTPResult(
        HTTP_PAYMENT_REQUIRED,
        "$test.seats_full",
        "application/json; charset=utf-8",
      ),
    );

    assert.equal(failure.getStatus(), HTTP_CONFLICT);
    assert.equal(failure.getBody(), "$page.settings.members.invite.failed");
  });
});
