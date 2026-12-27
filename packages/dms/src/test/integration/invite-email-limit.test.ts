import { randomUUID } from "node:crypto";
import { GetModel } from "@antelopejs/interface-database-decorators";
import { UserInviteModel } from "@antelopejs/interface-dms/db";
import { expect } from "chai";
import { getAuthConfig } from "../../config";
import { inviteMembers, resendPendingInvite } from "../../pages/members";
import { resetDatabase } from "../helpers/db";
import {
  captureEmailsInSuite,
  lastRenderedEmail,
  sentEmails,
} from "../helpers/emails";
import { httpRejectionOf } from "../helpers/http-rejection";

const TENANT = "invite-email-limit";
const HTTP_TOO_MANY_REQUESTS = 429;
const EMAILS_PER_ADDRESS = 10;
const TOO_MANY = "$page.settings.members.invite.too_many_emails";

describe("[integration] the invitation emails of one person", () => {
  captureEmailsInSuite();

  let userId: string;
  let previous: number | undefined;

  const invite = (...emails: string[]) =>
    inviteMembers(
      { emails, language: "en", asTenantOwner: true },
      { tenantId: TENANT, userId, name: "Ada" },
      undefined,
    );
  const pendingTo = async (email: string) => {
    const pending = await GetModel(UserInviteModel, TENANT).getByEmail(email);
    if (!pending) throw new Error(`no invitation to ${email}`);
    return pending;
  };

  beforeEach(async () => {
    await resetDatabase();
    sentEmails.length = 0;
    userId = randomUUID();
    previous = getAuthConfig().inviteEmailsPerHour;
  });
  afterEach(() => {
    getAuthConfig().inviteEmailsPerHour = previous;
  });

  it("name them in 200 characters at most (fails when an account's name is written whole)", async () => {
    await inviteMembers(
      { emails: ["grace@test.local"], language: "en", asTenantOwner: false },
      { tenantId: TENANT, userId, name: "Ada ".repeat(1_000) },
      undefined,
    );

    const email = await lastRenderedEmail("EmailAdminInvite");
    expect(email?.props).to.include({ inviterName: "Ada ".repeat(50) });
  });

  it("stop at one address, however often it is sent again, and leave its link", async () => {
    await invite("grace@test.local");
    const resend = async () =>
      resendPendingInvite(TENANT, (await pendingTo("grace@test.local"))._id, {
        userId,
        name: "Ada",
      });
    for (let sent = 1; sent < EMAILS_PER_ADDRESS; sent++) await resend();
    const kept = await pendingTo("grace@test.local");

    const refusal = await httpRejectionOf(resend());

    expect(refusal.getStatus()).to.equal(HTTP_TOO_MANY_REQUESTS);
    expect(sentEmails).to.have.length(EMAILS_PER_ADDRESS);
    expect((await pendingTo("grace@test.local"))._id).to.equal(kept._id);
  });

  it("stop at the configured number for all addresses, and say which were left out", async () => {
    getAuthConfig().inviteEmailsPerHour = 2;

    const results = await invite(
      "a@test.local",
      "b@test.local",
      "c@test.local",
    );

    expect(
      results.map(({ outcome, message }) => ({ outcome, message })),
    ).to.deep.equal([
      { outcome: "invited", message: undefined },
      { outcome: "invited", message: undefined },
      { outcome: "failed", message: TOO_MANY },
    ]);
    expect(sentEmails).to.have.length(2);
    expect(
      await GetModel(UserInviteModel, TENANT).getByEmail("c@test.local"),
    ).to.equal(undefined);
  });
});
