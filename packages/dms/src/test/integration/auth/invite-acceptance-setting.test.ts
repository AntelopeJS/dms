import { GetModel } from "@antelopejs/interface-database-decorators";
import { DEFAULT_TENANT_ID } from "@antelopejs/interface-dms/constants";
import { UserInviteModel } from "@antelopejs/interface-dms/db";
import { pageRoutePath } from "@antelopejs/interface-dms/page";
import type { AxiosInstance, AxiosResponse } from "axios";
import { expect } from "chai";
import { generateCode } from "2fa";
import { z } from "zod";
import { getAuthConfig } from "../../../config";
import { totpStepAt } from "../../../utils";
import {
  authorizedClient,
  parseAuthBody,
  type RegisteredUser,
  registerUser,
} from "../../helpers/auth";
import { resetDatabase } from "../../helpers/db";
import { captureEmailsInSuite, lastRenderedEmail } from "../../helpers/emails";
import {
  findUserByEmail,
  listUserInvitesByEmail,
  updateUserByEmail,
} from "../../helpers/fixtures";
import { createClient } from "../../helpers/http";
import { removeTenantMember } from "../../../pages/members";

const HTTP_OK = 200;
const HTTP_BAD_REQUEST = 400;
const HTTP_UNAUTHORIZED = 401;
const NEWCOMER = "newcomer@test.local";
const TOTP_SECRET = "JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP";
const LOGIN_REQUIRED = "error.invite_login_required";

const InviteEmailProps = z.object({ signupLink: z.string() });
const ChallengeBody = z.object({ two_factor_token: z.string() });

const tokenOf = (link: string): string =>
  new URL(link, "http://dms.test").searchParams.get("token") ?? "";

async function emailedToken(): Promise<string> {
  const email = await lastRenderedEmail("EmailAdminInvite");
  return tokenOf(InviteEmailProps.parse(email?.props).signupLink);
}

const post = (path: string, body: Record<string, string>) =>
  createClient().post(`/api/auth/${path}`, body);

function expectOk(answer: AxiosResponse): AxiosResponse {
  expect(answer.status, JSON.stringify(answer.data)).to.equal(HTTP_OK);
  return answer;
}

function expectRefusal(answer: AxiosResponse, reason: string): void {
  expect([answer.status, answer.data]).to.deep.equal([
    HTTP_BAD_REQUEST,
    reason,
  ]);
}

let admin: AxiosInstance;
let holder: RegisteredUser;

const invite = (email: string): Promise<AxiosResponse> =>
  admin.post(pageRoutePath("/settings/workspace/members", "/invite"), {
    emails: [email],
    roles: [],
    asTenantOwner: true,
    language: "en",
  });

async function copiedToken(email: string): Promise<string> {
  const [pending] = await listUserInvitesByEmail(email);
  const answer = await admin.post(
    pageRoutePath("/settings/workspace/invites", `/${pending?._id}/link`),
  );
  return tokenOf(z.object({ url: z.string() }).parse(answer.data).url);
}

const reachesMembers = async (accessToken: string): Promise<boolean> => {
  const list = await authorizedClient(accessToken).get(
    "/api/tables/members/list",
  );
  return list.status === HTTP_OK;
};

const signIn = (token: string) =>
  post("login", {
    email: holder.email,
    password: holder.password,
    invite: token,
  });

/** An admin and a person with an account but no workspace, the setting on. */
async function setScene(): Promise<void> {
  await resetDatabase();
  getAuthConfig().requireInviteAcceptance = true;
  const owner = await registerUser({ owner: true });
  admin = authorizedClient(owner.accessToken);
  holder = await registerUser();
  await removeTenantMember(DEFAULT_TENANT_ID, holder.userId);
}

function resetSetting(): void {
  getAuthConfig().requireInviteAcceptance = undefined;
}

describe("[integration] auth/invitations that ask for acceptance", () => {
  captureEmailsInSuite();
  beforeEach(setScene);
  afterEach(resetSetting);

  it("answers the inviter the same for an address with an account and one without", async () => {
    const [withAccount, without] = [
      expectOk(await invite(holder.email)),
      expectOk(await invite(NEWCOMER)),
    ];

    const anonymous = (answer: AxiosResponse, email: string): string =>
      JSON.stringify(answer.data).replaceAll(email, "someone");
    expect(anonymous(withAccount, holder.email)).to.equal(
      anonymous(without, NEWCOMER),
    );
    const rows = await GetModel(UserInviteModel, DEFAULT_TENANT_ID).getAll();
    expect(
      rows.map(({ email, asTenantOwner, isLinkEmailed }) => ({
        email,
        asTenantOwner,
        isLinkEmailed,
      })),
    ).to.have.deep.members(
      [holder.email, NEWCOMER].map((email) => ({
        email,
        asTenantOwner: true,
        isLinkEmailed: true,
      })),
    );
  });

  it("tells the holder of a copied link nothing about the address", async () => {
    const answers = [];
    for (const email of [holder.email, NEWCOMER]) {
      await invite(email);
      const token = await copiedToken(email);
      const check = await post("validate-invite-token", { token, email });
      const signup = await post("signup", {
        name: "Someone",
        email,
        password: "Someone-Passw0rd!",
        token,
      });
      expectRefusal(signup, LOGIN_REQUIRED);
      answers.push(expectOk(check).data);
    }
    expect(answers).to.deep.equal([{ joinBy: "login" }, { joinBy: "login" }]);
  });

  it("makes the account a member only when it signs in from the link", async () => {
    await invite(holder.email);
    const token = await emailedToken();
    const wrong = await post("login", {
      email: holder.email,
      password: "not the password",
      invite: token,
    });
    expect(wrong.status).to.equal(HTTP_UNAUTHORIZED);
    expect(
      expectOk(
        await post("validate-invite-token", { token, email: holder.email }),
      ).data,
    ).to.deep.equal({ joinBy: "login", hasAccount: true });

    const session = parseAuthBody(expectOk(await signIn(token)));

    expect(await reachesMembers(session.access_token)).to.equal(true);
    expect(await listUserInvitesByEmail(holder.email)).to.deep.equal([]);
  });

  it("lets a copied link be accepted by the account it names", async () => {
    await invite(holder.email);

    const joined = await signIn(await copiedToken(holder.email));

    expect(
      await reachesMembers(parseAuthBody(expectOk(joined)).access_token),
    ).to.equal(true);
  });

  it("refuses the link to another account, which stays out", async () => {
    await invite(NEWCOMER);

    expectRefusal(await signIn(await emailedToken()), "error.invalid_token");
  });
});

describe("[integration] auth/what an account needs to accept an invitation", () => {
  captureEmailsInSuite();
  beforeEach(setScene);
  afterEach(resetSetting);

  it("waits for the second factor of an account that has one", async () => {
    await updateUserByEmail(holder.email, {
      twoFactorMethods: ["totp"],
      twoFactorSecret: TOTP_SECRET,
    });
    await invite(holder.email);
    const invitation = await emailedToken();

    const challenge = ChallengeBody.parse(
      expectOk(await signIn(invitation)).data,
    );
    expect(await listUserInvitesByEmail(holder.email)).to.have.length(1);

    const verified = await post("verify-2fa", {
      token: challenge.two_factor_token,
      method: "totp",
      code: generateCode(TOTP_SECRET, totpStepAt(Date.now())),
      invite: invitation,
    });
    expect(
      await reachesMembers(parseAuthBody(expectOk(verified)).access_token),
    ).to.equal(true);
  });

  it("needs the emailed link for an account that never validated its address, and validates it", async () => {
    await updateUserByEmail(holder.email, { isValidated: false });
    await invite(holder.email);
    const emailed = await emailedToken();
    const copied = await copiedToken(holder.email);
    expectRefusal(await signIn(copied), "error.invite_email_link_required");
    expectRefusal(await signIn(emailed), "error.invite_replaced");

    await invite(holder.email);
    expectOk(await signIn(await emailedToken()));

    expect((await findUserByEmail(holder.email)).isValidated).to.equal(true);
  });

  it("still creates an account from the emailed link", async () => {
    await invite(NEWCOMER);

    expectOk(
      await post("signup", {
        name: "New",
        email: NEWCOMER,
        password: "Newcomer-Passw0rd!",
        token: await emailedToken(),
      }),
    );
  });
});
