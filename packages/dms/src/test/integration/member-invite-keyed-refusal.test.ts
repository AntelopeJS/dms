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
const SEATS_FULL = { message: "$test.seats_full", params: { seats: 3 } };

describe("[integration] an invite batch whose only address a hook refused with params", () => {
  beforeEach(resetDatabase);

  it("answers the refusal's key and params as a JSON body (fails on a batch that flattens them into a text body the error presenter reads as an unknown key)", async () => {
    const refuse = () => {
      throw new HTTPResult(HTTP_PAYMENT_REQUIRED, SEATS_FULL);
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
      const failure = batchFailure(results);

      assert.equal(failure.getStatus(), HTTP_CONFLICT);
      assert.equal(failure.getContentType(), "application/json");
      assert.deepEqual(JSON.parse(failure.getBody()), SEATS_FULL);
    } finally {
      UnregisterHook(Hook.INVITE_BEING_CREATED, refuse);
    }
  });
});
