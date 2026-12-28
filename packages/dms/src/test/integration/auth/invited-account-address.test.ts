import { GetModel } from "@antelopejs/interface-database-decorators";
import { DEFAULT_TENANT_ID } from "@antelopejs/interface-dms/constants";
import {
  RoleModel,
  TenantMemberModel,
  TenantModel,
} from "@antelopejs/interface-dms/db";
import {
  createUserInviteToken,
  inviteUserToTenant,
} from "@antelopejs/interface-dms/invites";
import { pageRoutePath } from "@antelopejs/interface-dms/page";
import type { AxiosInstance, AxiosResponse } from "axios";
import { expect } from "chai";
import { z } from "zod";
import { removeTenantMember } from "../../../pages/members";
import {
  authorizedClient,
  loginUser,
  parseAuthBody,
  type RegisteredUser,
  registerUser,
} from "../../helpers/auth";
import { resetDatabase } from "../../helpers/db";
import {
  captureEmailsInSuite,
  lastRenderedEmail,
  renderedEmails,
} from "../../helpers/emails";
import {
  findUserByEmail,
  listUserInvitesByEmail,
  updateUserByEmail,
} from "../../helpers/fixtures";
import { createClient } from "../../helpers/http";
import { parseBody } from "../../helpers/parse-body";

const HTTP_OK = 200;
const HTTP_BAD_REQUEST = 400;
const HTTP_UNAUTHORIZED = 401;
const HTTP_FORBIDDEN = 403;
const OWN_WORKSPACE = "invited-account-own-workspace";
const THIRD_WORKSPACE = "invited-account-third-workspace";
const NEW_PASSWORD = "InviteePassw0rd!";
const MEMBER_EDITOR = "invited-account-member-editor";
const TEST_TIMEOUT_MS = 20 * 1000;
const MEMBERS_PAGE = "/settings/workspace/members";
const INVITES_PAGE = "/settings/workspace/invites";

const InviteBody = z.object({
  results: z.tuple([z.object({ outcome: z.string() })]),
});
const LinkBody = z.object({ url: z.string() });
const InviteEmailProps = z.object({ signupLink: z.string() });

interface Scene {
  /** The owner of the inviting workspace, who owns the platform too. */
  company: AxiosInstance;
  /** Holds an account, and a workspace of its own. */
  holder: RegisteredUser;
}

const tokenOf = (link: string): string =>
  new URL(link, "http://dms.test").searchParams.get("token") ?? "";

async function emailedToken(): Promise<string> {
  const email = await lastRenderedEmail("EmailAdminInvite");
  return tokenOf(InviteEmailProps.parse(email?.props).signupLink);
}

function expectOk(answer: AxiosResponse): void {
  expect(answer.status, JSON.stringify(answer.data)).to.equal(HTTP_OK);
}

async function workspacesOf(userId: string): Promise<string[]> {
  const workspaces = [DEFAULT_TENANT_ID, OWN_WORKSPACE, THIRD_WORKSPACE];
  const seats = await Promise.all(
    workspaces.map((id) => GetModel(TenantMemberModel, id).getByUser(userId)),
  );
  return workspaces.filter((_, index) => seats[index]);
}

const signUp = (email: string, token: string): Promise<AxiosResponse> =>
  createClient().post("/api/auth/signup", {
    name: "Invitee",
    email,
    password: NEW_PASSWORD,
    token,
  });

async function addSeat(
  workspace: string,
  userId: string,
  roleIds: string[],
  isTenantOwner: boolean,
): Promise<void> {
  await GetModel(TenantMemberModel, workspace).insert({
    _id: `${workspace}:${userId}`,
    userId,
    roleIds,
    isTenantOwner,
    joinedAt: new Date(),
    invitedBy: null,
  });
}

/** Moves the account to a workspace of its own, whose members it may edit. */
async function moveToOwnWorkspace(userId: string): Promise<void> {
  const members = GetModel(TenantMemberModel, DEFAULT_TENANT_ID);
  const seat = await members.getByUser(userId);
  if (!seat) throw new Error("The account has no seat to move");
  await members.delete(seat._id);
  await GetModel(RoleModel, OWN_WORKSPACE).insert({
    _id: MEMBER_EDITOR,
    name: "Member editor",
    permissions: [
      "settings.workspace.members",
      "settings.workspace.members.table",
      "settings.workspace.members.table.list",
      "settings.workspace.members.table.view",
      "settings.workspace.members.table.edit",
    ],
  });
  await addSeat(OWN_WORKSPACE, userId, [MEMBER_EDITOR], true);
}

async function setScene(isValidated: boolean): Promise<Scene> {
  renderedEmails.length = 0;
  await resetDatabase();
  await GetModel(TenantModel).insert([
    { _id: OWN_WORKSPACE, name: "Own" },
    { _id: THIRD_WORKSPACE, name: "Third" },
  ]);
  const owner = await registerUser({ owner: true });
  const holder = await registerUser();
  await moveToOwnWorkspace(holder.userId);
  await updateUserByEmail(holder.email, { isValidated });
  return { company: authorizedClient(owner.accessToken), holder };
}

async function invite(company: AxiosInstance, email: string): Promise<string> {
  const answer = await company.post(pageRoutePath(MEMBERS_PAGE, "/invite"), {
    emails: [email],
    roles: [],
    asTenantOwner: true,
    language: "en",
  });
  expectOk(answer);
  return parseBody(InviteBody, answer).results[0].outcome;
}

async function onPendingInvite(
  company: AxiosInstance,
  email: string,
  action: "link" | "resend",
): Promise<AxiosResponse> {
  const [pending] = await listUserInvitesByEmail(email);
  if (!pending) throw new Error(`No pending invitation for ${email}`);
  const answer = await company.post(
    pageRoutePath(INVITES_PAGE, `/${pending._id}/${action}`),
  );
  expectOk(answer);
  return answer;
}

async function copiedToken(
  company: AxiosInstance,
  email: string,
): Promise<string> {
  const answer = await onPendingInvite(company, email, "link");
  return tokenOf(parseBody(LinkBody, answer).url);
}

describe("[integration] auth/an invited address its account has validated", function () {
  this.timeout(TEST_TIMEOUT_MS);
  captureEmailsInSuite();

  it("adds the account at once", async () => {
    const { company, holder } = await setScene(true);

    expect(await invite(company, holder.email)).to.equal("added");
    expect(await workspacesOf(holder.userId)).to.deep.equal([
      DEFAULT_TENANT_ID,
      OWN_WORKSPACE,
    ]);
  });
});

describe("[integration] auth/an invited address its account has not validated", function () {
  this.timeout(TEST_TIMEOUT_MS);
  captureEmailsInSuite();

  let company: AxiosInstance;
  let holder: RegisteredUser;

  beforeEach(async () => {
    ({ company, holder } = await setScene(false));
  });

  it("emails an invitation and gives the account no access", async () => {
    expect(await invite(company, holder.email)).to.equal("invited");

    expect(await emailedToken()).to.not.equal("");
    expect(await workspacesOf(holder.userId)).to.deep.equal([OWN_WORKSPACE]);
    const session = await loginUser(holder.email, holder.password);
    const opened = await createClient().post("/api/auth/switch-tenant", {
      refreshToken: session.refreshToken,
      tenantId: DEFAULT_TENANT_ID,
    });
    expect(opened.status).to.equal(HTTP_FORBIDDEN);
  });

  it("lets the reader of the emailed link in, with the workspace the account had", async () => {
    await invite(company, holder.email);

    const joined = await signUp(holder.email, await emailedToken());

    expectOk(joined);
    const session = authorizedClient(parseAuthBody(joined).access_token);
    expectOk(await session.get("/api/tables/members/list"));
    expect(await workspacesOf(holder.userId)).to.deep.equal([
      DEFAULT_TENANT_ID,
      OWN_WORKSPACE,
    ]);
    expect((await findUserByEmail(holder.email)).isValidated).to.equal(true);
  });

  it("ends the access the account had once the emailed link is used", async () => {
    await invite(company, holder.email);
    expectOk(await signUp(holder.email, await emailedToken()));

    const session = await authorizedClient(holder.accessToken).get(
      "/api/auth/me",
    );
    const login = await createClient().post("/api/auth/login", {
      email: holder.email,
      password: holder.password,
    });
    expect(session.status).to.equal(HTTP_UNAUTHORIZED);
    expect(login.status).to.equal(HTTP_UNAUTHORIZED);
  });

  it("refuses a link an admin copied, and leaves the account as it was", async () => {
    await invite(company, holder.email);

    const refused = await signUp(
      holder.email,
      await copiedToken(company, holder.email),
    );

    expect(refused.status).to.equal(HTTP_BAD_REQUEST);
    expect(await workspacesOf(holder.userId)).to.deep.equal([OWN_WORKSPACE]);
    await loginUser(holder.email, holder.password);
  });

  it("refuses a copied link after an admin edited the invitation", async () => {
    await invite(company, holder.email);
    const token = await copiedToken(company, holder.email);
    const [pending] = await listUserInvitesByEmail(holder.email);

    await company.put(
      `/api/tables/admin-invites/edit?id=${encodeURIComponent(String(pending?._id))}`,
      { firstname: "Ada", isLinkEmailed: true },
    );

    const refused = await signUp(holder.email, token);
    expect(refused.status).to.equal(HTTP_BAD_REQUEST);
    expect(await workspacesOf(holder.userId)).to.deep.equal([OWN_WORKSPACE]);
  });

  it("ends the pending invitation once the account is added at once (fails when its link lets a removed member back in)", async () => {
    expect(await invite(company, holder.email)).to.equal("invited");
    const token = await emailedToken();
    await updateUserByEmail(holder.email, { isValidated: true });
    expect(await invite(company, holder.email)).to.equal("added");
    expect(await listUserInvitesByEmail(holder.email)).to.deep.equal([]);

    await removeTenantMember(DEFAULT_TENANT_ID, holder.userId);
    await createClient().post("/api/auth/login", {
      email: holder.email,
      password: holder.password,
      invite: token,
    });

    expect(await workspacesOf(holder.userId)).to.deep.equal([OWN_WORKSPACE]);
  });

  it("lets the invitee in once a copied invitation is emailed again", async () => {
    await invite(company, holder.email);
    await copiedToken(company, holder.email);
    await onPendingInvite(company, holder.email, "resend");

    expectOk(await signUp(holder.email, await emailedToken()));
  });
});

describe("[integration] auth/what proves the address of an account", function () {
  this.timeout(TEST_TIMEOUT_MS);
  captureEmailsInSuite();

  let company: AxiosInstance;
  let holder: RegisteredUser;

  beforeEach(async () => {
    ({ company, holder } = await setScene(false));
  });

  const markVerified = (client: AxiosInstance, workspace: string) =>
    client.post(
      pageRoutePath(
        MEMBERS_PAGE,
        `/${workspace}:${holder.userId}/validate-email`,
      ),
    );

  it("is not a link whose caller says nothing about it", async () => {
    const invited = await inviteUserToTenant({
      tenantId: DEFAULT_TENANT_ID,
      email: holder.email,
    });
    if (invited.kind !== "invited" || !invited.token)
      throw new Error("Expected an invitation and its token");

    const refused = await signUp(holder.email, invited.token);

    expect(refused.status).to.equal(HTTP_BAD_REQUEST);
    expect(await workspacesOf(holder.userId)).to.deep.equal([OWN_WORKSPACE]);
  });

  it("is a link its caller states it emails to the address", async () => {
    const { token } = await createUserInviteToken({
      tenantId: DEFAULT_TENANT_ID,
      email: holder.email,
      language: "en",
      roleIds: [],
      asTenantOwner: false,
      callerEmailsLink: true,
    });

    expectOk(await signUp(holder.email, token ?? ""));

    expect((await findUserByEmail(holder.email)).isValidated).to.equal(true);
  });

  it("is not a sign-up through a copied link", async () => {
    const email = "copied-link@test.local";
    await invite(company, email);
    expectOk(await signUp(email, await copiedToken(company, email)));

    const elsewhere = await inviteUserToTenant({
      tenantId: THIRD_WORKSPACE,
      email,
    });

    expect(elsewhere.kind).to.equal("invited");
    const { _id } = await findUserByEmail(email);
    expect(await workspacesOf(_id)).to.deep.equal([DEFAULT_TENANT_ID]);
  });

  it("is not the word of a workspace's owner", async () => {
    const session = await loginUser(holder.email, holder.password);

    const refused = await markVerified(
      authorizedClient(session.accessToken),
      OWN_WORKSPACE,
    );

    expect(refused.status).to.equal(HTTP_FORBIDDEN);
    expect((await findUserByEmail(holder.email)).isValidated).to.equal(false);
  });

  it("can be the word of a platform owner", async () => {
    await addSeat(DEFAULT_TENANT_ID, holder.userId, [], false);

    expectOk(await markVerified(company, DEFAULT_TENANT_ID));

    expect((await findUserByEmail(holder.email)).isValidated).to.equal(true);
  });
});
