import type { MemberTokenGrant } from "@antelopejs/interface-dms/auth";
import { expect } from "chai";
import {
  issueMemberToken,
  MEMBER_TOKEN_MAX_TTL_MS,
} from "../../../implementations/dms-auth/services";

const VALID: MemberTokenGrant = {
  userId: "member-token-grant-user",
  tenantId: "member-token-grant-tenant",
  scope: "read",
  ttlMs: 60_000,
  sessionId: "member-token-grant-session",
};

async function refusal(grant: MemberTokenGrant): Promise<string> {
  try {
    await issueMemberToken(grant);
  } catch (error: unknown) {
    return error instanceof Error ? error.message : String(error);
  }
  throw new Error(`issued a token for ${JSON.stringify(grant)}`);
}

describe("[unit] member token grants", () => {
  for (const ttlMs of [
    0,
    -1,
    Number.NaN,
    Number.POSITIVE_INFINITY,
    MEMBER_TOKEN_MAX_TTL_MS + 1,
  ]) {
    it(`refuses a ttlMs of ${String(ttlMs)}`, async () => {
      expect(await refusal({ ...VALID, ttlMs })).to.match(/ttlMs/);
    });
  }

  it("refuses an empty tenantId", async () => {
    expect(await refusal({ ...VALID, tenantId: "" })).to.match(/tenantId/);
    expect(await refusal({ ...VALID, tenantId: "  " })).to.match(/tenantId/);
  });

  it("refuses a grant bound to no sign-in session", async () => {
    expect(await refusal({ ...VALID, sessionId: "" })).to.match(/sessionId/);
    expect(await refusal({ ...VALID, sessionId: "  " })).to.match(/sessionId/);
    expect(
      await refusal(Object.assign({}, VALID, { sessionId: undefined })),
    ).to.match(/sessionId/);
  });

  it("refuses a scope other than read or read-write", async () => {
    for (const scope of ["admin", "write", ""]) {
      expect(await refusal(Object.assign({}, VALID, { scope }))).to.match(
        /scope/,
      );
    }
  });
});
