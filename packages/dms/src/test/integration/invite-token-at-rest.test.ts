import { strict as assert } from "node:assert";
import { GetModel } from "@antelopejs/interface-database-decorators";
import { UserInviteModel } from "@antelopejs/interface-dms/db";
import { InviteResolutionsModel } from "@antelopejs/interface-dms/db/internal/inviteResolutions.model";
import {
  Hook,
  RegisterHook,
  UnregisterHook,
} from "@antelopejs/interface-dms/hooks";
import {
  type CreateUserInviteTokenOptions,
  createUserInviteToken,
  inviteUserToTenant,
} from "@antelopejs/interface-dms/invites";
import { copyInviteLink } from "../../pages/members";
import { resetDatabase } from "../helpers/db";
import { captureEmailsInSuite, renderedEmails } from "../helpers/emails";

const TENANT = "invite-token-at-rest-tenant";

const OPTIONS: CreateUserInviteTokenOptions = {
  tenantId: TENANT,
  email: "at-rest@example.test",
  language: "en",
  roleIds: [],
  asTenantOwner: false,
};

/** Every invitation row and invitation decision the tenant stores, as text. */
async function storedText(): Promise<string> {
  const invites = await GetModel(UserInviteModel, TENANT).getAll();
  const decisions = await GetModel(InviteResolutionsModel, TENANT).getAll();
  return JSON.stringify([invites, decisions]);
}

async function created(): Promise<{ inviteId: string; token: string }> {
  const { inviteId, token } = await createUserInviteToken(OPTIONS);
  assert.ok(token, "the call that creates an invitation receives its token");
  return { inviteId, token };
}

async function invitationHolding(token: string): Promise<string | undefined> {
  return (await GetModel(UserInviteModel, TENANT).getByToken(token))?._id;
}

/** The tokens of the invitation emails the suite captured, oldest first. */
function emailedTokens(): string[] {
  return renderedEmails.flatMap(({ template, props }) => {
    if (template !== "EmailAdminInvite" || !("signupLink" in props)) return [];
    const link = String(props.signupLink);
    return new URL(link, "http://dms.test").searchParams.get("token") ?? [];
  });
}

describe("[integration] invitation tokens at rest", () => {
  captureEmailsInSuite();

  beforeEach(async () => {
    await resetDatabase();
    renderedEmails.length = 0;
  });

  it("stores no token in clear, and finds the invitation by the token its link carries", async () => {
    const { inviteId, token } = await created();

    assert.ok(!(await storedText()).includes(token));
    assert.equal(await invitationHolding(token), inviteId);
  });

  it("keeps no token in clear in the decision that retires a resent invitation", async () => {
    const first = await created();
    const invite = await GetModel(UserInviteModel, TENANT).get(first.inviteId);
    const resent = await createUserInviteToken({
      ...OPTIONS,
      replacesInvite: invite,
      replacementReason: "resent",
    });
    assert.ok(resent.token);

    const stored = await storedText();
    assert.ok(!stored.includes(first.token));
    assert.ok(!stored.includes(resent.token));
    assert.equal(await invitationHolding(first.token), undefined);
    assert.equal(await invitationHolding(resent.token), resent.inviteId);
  });

  it("copies a link under a newly minted token, which retires the emailed one", async () => {
    const emailed = await created();

    const { url } = await copyInviteLink(TENANT, emailed.inviteId);
    const copied = new URL(url, "http://dms.test").searchParams.get("token");

    assert.ok(copied);
    assert.notEqual(copied, emailed.token);
    assert.ok(await invitationHolding(copied));
    assert.equal(await invitationHolding(emailed.token), undefined);
  });

  it("emails a working link when a retry yields to the invitation a failed call stored", async () => {
    await created();
    const failCreated = () => {
      throw new Error("creation hook failed");
    };
    RegisterHook(Hook.INVITE_CREATED, failCreated);
    try {
      await assert.rejects(
        inviteUserToTenant({ ...OPTIONS, sendEmail: true }),
        /creation hook failed/,
      );
    } finally {
      UnregisterHook(Hook.INVITE_CREATED, failCreated);
    }

    const retried = await inviteUserToTenant({
      ...OPTIONS,
      sendEmail: true,
      awaitEmailDelivery: true,
    });

    assert.equal(retried.kind, "invited");
    const tokens = emailedTokens();
    assert.equal(tokens.length, 1);
    assert.equal(
      await invitationHolding(tokens[0] ?? ""),
      retried.kind === "invited" ? retried.inviteId : undefined,
    );
  });

  it("reads the replaced invitation while its replacement is stored too, whichever id sorts first", async () => {
    const { inviteId } = await created();
    const invites = GetModel(UserInviteModel, TENANT);
    const invite = await invites.get(inviteId);
    assert.ok(invite);
    const replacementId = "0-sorts-before-any-uuid";
    await invites.insert(
      Object.assign({}, invite, {
        _id: replacementId,
        createdAt: new Date(invite.createdAt.getTime() + 1),
        creationResolutionId: "resolution",
      }),
    );
    assert.ok(replacementId < inviteId);

    assert.equal((await invites.getByEmail(OPTIONS.email))?._id, inviteId);
  });
});
