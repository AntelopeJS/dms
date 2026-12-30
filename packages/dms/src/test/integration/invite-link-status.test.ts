import { GetModel } from "@antelopejs/interface-database-decorators";
import { assert, expect } from "chai";
import { type UserInvite, UserInviteModel } from "@antelopejs/interface-dms/db";
import { createUserInviteToken } from "@antelopejs/interface-dms/invites";
import { hashInviteToken } from "@antelopejs/interface-dms/db/internal/invite-token";
import { resetDatabase } from "../helpers/db";
import { createClient } from "../helpers/http";
import { retireInvite } from "../helpers/invite-resolution-fixtures";

const TENANT = "invite-link-status-tenant";
const INVITE_ID = "invite-link-status-invite";
const TOKEN = "invite-link-status-token";
const EMAIL = "invitee@example.test";
const OTHER_EMAIL = "someone-else@example.test";
const UNKNOWN_TOKEN = "invite-link-status-unknown";
const USER = "invite-link-status-user";
const FUTURE_MS = 60_000;
const HTTP_OK = 200;
const HTTP_BAD_REQUEST = 400;

async function seedInvite(expiresAt: Date): Promise<UserInvite> {
  const invites = GetModel(UserInviteModel, TENANT);
  await invites.insert({
    _id: INVITE_ID,
    token: hashInviteToken(TOKEN),
    email: EMAIL,
    firstname: null,
    lastname: null,
    language: "en",
    roles_ids: [],
    asTenantOwner: false,
    expiresAt,
    extensions: null,
  });
  const invite = await invites.get(INVITE_ID);
  assert.isDefined(invite);
  return invite;
}

/** The refusal the signup page reads when it opens on this link. */
async function refusalOf(
  token: string,
  email: string,
): Promise<string | undefined> {
  const response = await createClient().post(
    "/api/auth/validate-invite-token",
    { token, email },
  );
  if (response.status === HTTP_OK) return undefined;
  expect(response.status, JSON.stringify(response.data)).to.equal(
    HTTP_BAD_REQUEST,
  );
  return String(response.data);
}

describe("[integration] auth/validate-invite-token", () => {
  beforeEach(async () => {
    await resetDatabase();
  });

  it("accepts a pending invitation", async () => {
    await seedInvite(new Date(Date.now() + FUTURE_MS));
    expect(await refusalOf(TOKEN, EMAIL)).to.equal(undefined);
  });

  it("says a pending invitation past its date has expired", async () => {
    await seedInvite(new Date(0));
    expect(await refusalOf(TOKEN, EMAIL)).to.equal("error.invite_expired");
  });

  it("says a revoked invitation was revoked", async () => {
    const invite = await seedInvite(new Date(Date.now() + FUTURE_MS));
    await retireInvite(TENANT, invite, "cancelled");
    expect(await refusalOf(TOKEN, EMAIL)).to.equal("error.invite_revoked");
  });

  it("says a resent invitation was replaced by a newer email", async () => {
    const invite = await seedInvite(new Date(Date.now() + FUTURE_MS));
    const { token } = await createUserInviteToken({
      tenantId: TENANT,
      email: EMAIL,
      language: "en",
      roleIds: [],
      asTenantOwner: false,
      replacesInvite: invite,
      replacementReason: "resent",
    });

    assert.isDefined(token);
    expect(await refusalOf(TOKEN, EMAIL)).to.equal("error.invite_replaced");
    expect(await refusalOf(token, EMAIL)).to.equal(undefined);
  });

  it("says an invitation the cleanup expired has expired", async () => {
    const invite = await seedInvite(new Date(0));
    await retireInvite(TENANT, invite, "expired");
    expect(await refusalOf(TOKEN, EMAIL)).to.equal("error.invite_expired");
  });

  it("says an accepted invitation was already used", async () => {
    const invite = await seedInvite(new Date(Date.now() + FUTURE_MS));
    await retireInvite(TENANT, invite, "accepted", USER);
    expect(await refusalOf(TOKEN, EMAIL)).to.equal("error.invite_used");
  });

  it("tells nothing about a retired invitation to another address", async () => {
    const invite = await seedInvite(new Date(Date.now() + FUTURE_MS));
    await retireInvite(TENANT, invite, "cancelled");
    expect(await refusalOf(TOKEN, OTHER_EMAIL)).to.equal("error.invalid_token");
    expect(await refusalOf(UNKNOWN_TOKEN, EMAIL)).to.equal(
      "error.invalid_token",
    );
  });

  it("refuses a pending invitation claimed for another address", async () => {
    await seedInvite(new Date(Date.now() + FUTURE_MS));
    expect(await refusalOf(TOKEN, OTHER_EMAIL)).to.equal("error.invalid_token");
  });
});
