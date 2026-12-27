import { ImplementInterface } from "@antelopejs/interface-core";
import { GetModel } from "@antelopejs/interface-database-decorators";
import { expect } from "chai";
import {
  type AdminInviteEmailContext,
  sendAdminInviteEmail,
} from "@antelopejs/interface-dms/auth";
import { TenantModel, UserInviteModel } from "@antelopejs/interface-dms/db";
import { inviteUserToTenant } from "@antelopejs/interface-dms/invites";

const WORKSPACE_ID = "tenant-invite-email-workspace";
const WORKSPACE_NAME = "Storefront";
const INVITEE_EMAIL = "invitee@acme.dev";

interface SentInviteEmail {
  email: string;
  token: string;
  inviteeName?: string;
  context?: AdminInviteEmailContext;
}

describe("[unit] interfaces/dms — tenant invitation emails", () => {
  const sent: SentInviteEmail[] = [];

  before(async () => {
    ImplementInterface(
      { sendAdminInviteEmail },
      {
        sendAdminInviteEmail: async (email, token, inviteeName, context) => {
          sent.push({ email, token, inviteeName, context });
        },
      },
    );
    const now = new Date();
    await GetModel(TenantModel).insert({
      _id: WORKSPACE_ID,
      name: WORKSPACE_NAME,
      createdAt: now,
      updatedAt: now,
    });
  });

  beforeEach(() => {
    sent.length = 0;
  });

  it("names the workspace and the inviter, in the invitation's language", async () => {
    const result = await inviteUserToTenant({
      tenantId: WORKSPACE_ID,
      email: INVITEE_EMAIL,
      firstname: "Ada",
      lastname: "Lovelace",
      language: "fr",
      inviterName: "Grace Hopper",
      sendEmail: true,
      awaitEmailDelivery: true,
    });

    if (result.kind !== "invited") throw new Error("Expected an invitation");
    expect(result.emailDelivery).to.equal("sent");
    expect(sent).to.have.length(1);
    expect(sent[0].email).to.equal(INVITEE_EMAIL);
    const invites = GetModel(UserInviteModel, WORKSPACE_ID);
    const opened = await invites.getByToken(sent[0].token);
    expect(opened?._id).to.equal(result.inviteId);
    expect(result, "a link the caller could show").to.not.have.property(
      "token",
    );
    expect(sent[0].inviteeName).to.equal("Ada Lovelace");
    expect(sent[0].context).to.deep.equal({
      workspaceName: WORKSPACE_NAME,
      inviterName: "Grace Hopper",
      language: "fr",
    });
  });

  it("emails the address it stores, without the case and spaces it was typed with (fails when the link carries the address as typed)", async () => {
    await inviteUserToTenant({
      tenantId: WORKSPACE_ID,
      email: " Carol@Acme.dev ",
      sendEmail: true,
      awaitEmailDelivery: true,
    });
    expect(sent.map(({ email }) => email)).to.deep.equal(["carol@acme.dev"]);
  });
});
