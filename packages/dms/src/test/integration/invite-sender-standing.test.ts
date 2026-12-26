import { GetModel } from "@antelopejs/interface-database-decorators";
import { DEFAULT_TENANT_ID } from "@antelopejs/interface-dms/constants";
import { RoleModel, TenantMemberModel } from "@antelopejs/interface-dms/db";
import { createUserInviteToken } from "@antelopejs/interface-dms/invites";
import { pageRoutePath } from "@antelopejs/interface-dms/page";
import type { AxiosResponse } from "axios";
import { expect } from "chai";
import { z } from "zod";
import { removeTenantMember } from "../../pages/members";
import {
  authorizedClient,
  type RegisteredUser,
  registerUser,
} from "../helpers/auth";
import { resetDatabase } from "../helpers/db";
import {
  captureEmailsInSuite,
  lastRenderedEmail,
  renderedEmails,
} from "../helpers/emails";
import { listUserInvitesByEmail } from "../helpers/fixtures";
import { createClient } from "../helpers/http";
import { parseBody } from "../helpers/parse-body";

const HTTP_OK = 200;
const HTTP_BAD_REQUEST = 400;
const HTTP_FORBIDDEN = 403;
const INVITEE = "planted@test.local";
const INVITER_ROLE = "invite-sender-inviter";
const READER_ROLE = "invite-sender-reader";
const EDITOR_ROLE = "invite-sender-editor";
const MEMBERS_PAGE = "/settings/workspace/members";
const INVITES_PAGE = "/settings/workspace/invites";
const REVOKED = "error.invite_revoked";
const EXPIRED = "error.invite_expired";

const InviteEmailProps = z.object({ signupLink: z.string() });
const LinkBody = z.object({ url: z.string() });

const tokenOf = (link: string): string =>
  new URL(link, "http://dms.test").searchParams.get("token") ?? "";

async function emailedToken(): Promise<string> {
  const email = await lastRenderedEmail("EmailAdminInvite");
  return tokenOf(InviteEmailProps.parse(email?.props).signupLink);
}

const signUp = (token: string): Promise<AxiosResponse> =>
  createClient().post("/api/auth/signup", {
    name: "Invitee",
    email: INVITEE,
    password: "InviteePassw0rd!",
    token,
  });

async function expectRefused(token: string, reason: string): Promise<void> {
  const answer = await signUp(token);
  expect(answer.status).to.equal(HTTP_BAD_REQUEST);
  expect(answer.data).to.equal(reason);
}

async function expectJoined(token: string): Promise<void> {
  const answer = await signUp(token);
  expect(answer.status, JSON.stringify(answer.data)).to.equal(HTTP_OK);
}

const members = () => GetModel(TenantMemberModel, DEFAULT_TENANT_ID);

async function giveRoles(userId: string, roleIds: string[]): Promise<void> {
  const seat = await members().getByUser(userId);
  if (!seat) throw new Error("The user has no seat");
  await members().update(seat._id, { roleIds });
}

async function memberWith(roleIds: string[]): Promise<RegisteredUser> {
  const user = await registerUser();
  await giveRoles(user.userId, roleIds);
  return user;
}

async function inviteOwner(sender: RegisteredUser): Promise<string> {
  const answer = await authorizedClient(sender.accessToken).post(
    pageRoutePath(MEMBERS_PAGE, "/invite"),
    { emails: [INVITEE], roles: [], asTenantOwner: true, language: "en" },
  );
  expect(answer.status, JSON.stringify(answer.data)).to.equal(HTTP_OK);
  return emailedToken();
}

async function requestOnPending(
  sender: RegisteredUser,
  action: "link" | "resend",
): Promise<AxiosResponse> {
  const [pending] = await listUserInvitesByEmail(INVITEE);
  return authorizedClient(sender.accessToken).post(
    pageRoutePath(INVITES_PAGE, `/${pending?._id}/${action}`),
  );
}

async function onPending(
  sender: RegisteredUser,
  action: "link" | "resend",
): Promise<AxiosResponse> {
  const answer = await requestOnPending(sender, action);
  expect(answer.status, JSON.stringify(answer.data)).to.equal(HTTP_OK);
  return answer;
}

describe("[integration] an invitation and the standing of its sender", () => {
  captureEmailsInSuite();

  let owner: RegisteredUser;
  let sender: RegisteredUser;

  beforeEach(async () => {
    await resetDatabase();
    owner = await registerUser({ owner: true });
    await GetModel(RoleModel, DEFAULT_TENANT_ID).insert([
      {
        _id: INVITER_ROLE,
        name: "Inviter",
        permissions: [
          "settings.workspace",
          "settings.workspace.members",
          "settings.workspace.members.table",
          "settings.workspace.members.table.list",
          "settings.workspace.members.table.add",
        ],
      },
      {
        _id: READER_ROLE,
        name: "Reader",
        permissions: ["settings.workspace", "settings.workspace.invites"],
      },
      {
        _id: EDITOR_ROLE,
        name: "Editor",
        permissions: [
          "settings.workspace",
          "settings.workspace.invites",
          "settings.workspace.invites.table",
          "settings.workspace.invites.table.list",
          "settings.workspace.invites.table.view",
          "settings.workspace.invites.table.edit",
        ],
      },
    ]);
    sender = await memberWith([INVITER_ROLE]);
  });

  it("works while its sender may invite", async () => {
    await expectJoined(await inviteOwner(sender));
  });

  it("ends when its sender is removed, until another admin resends it", async () => {
    const token = await inviteOwner(sender);

    await removeTenantMember(DEFAULT_TENANT_ID, sender.userId);

    await expectRefused(token, EXPIRED);
    await onPending(owner, "resend");
    await expectJoined(await emailedToken());
  });

  it("is refused for a sender whose membership went without a removal (fails when only the removal hook ends it)", async () => {
    const token = await inviteOwner(sender);

    const seat = await members().getByUser(sender.userId);
    await members().delete(seat?._id ?? "");

    await expectRefused(token, REVOKED);
  });

  it("is refused once its sender loses the role that let them invite, and works when they get it back", async () => {
    const token = await inviteOwner(sender);

    await giveRoles(sender.userId, [READER_ROLE]);
    await expectRefused(token, REVOKED);

    await giveRoles(sender.userId, [INVITER_ROLE]);
    await expectJoined(token);
  });

  it("is refused once the role itself loses the permission", async () => {
    const token = await inviteOwner(sender);

    await GetModel(RoleModel, DEFAULT_TENANT_ID).update(INVITER_ROLE, {
      permissions: ["settings.workspace", "settings.workspace.members"],
    });

    await expectRefused(token, REVOKED);
  });

  it("follows the member who last resent it", async () => {
    await inviteOwner(owner);
    const resender = await memberWith([EDITOR_ROLE]);
    await onPending(resender, "resend");
    const token = await emailedToken();

    await giveRoles(resender.userId, [READER_ROLE]);
    await expectRefused(token, REVOKED);

    await giveRoles(resender.userId, [EDITOR_ROLE]);
    await expectJoined(token);
  });

  it("stays refused for a sender who kept only the page of invitations, and is sent again by nobody without the right to edit it (fails when the page permission is enough to resend)", async () => {
    const token = await inviteOwner(sender);
    await giveRoles(sender.userId, [READER_ROLE]);
    renderedEmails.length = 0;

    const refused = await requestOnPending(sender, "resend");

    expect(refused.status).to.equal(HTTP_FORBIDDEN);
    expect(renderedEmails).to.deep.equal([]);
    await expectRefused(token, REVOKED);
  });

  it("follows the right to edit invitations of the member who copied its link (fails when the page permission stands for it)", async () => {
    await inviteOwner(owner);
    const editor = await memberWith([EDITOR_ROLE]);
    const copied = await onPending(editor, "link");
    const token = tokenOf(parseBody(LinkBody, copied).url);

    await giveRoles(editor.userId, [READER_ROLE]);
    await expectRefused(token, REVOKED);

    await giveRoles(editor.userId, [EDITOR_ROLE]);
    await expectJoined(token);
  });

  it("gives its link only to a member who may edit invitations, and keeps the emailed one working (fails when the page permission is enough)", async () => {
    const emailed = await inviteOwner(owner);
    const reader = await memberWith([READER_ROLE]);

    const refused = await requestOnPending(reader, "link");

    expect(refused.status).to.equal(HTTP_FORBIDDEN);
    await expectJoined(emailed);
  });

  it("does not ask for a permission the module that sent it did not name", async () => {
    const member = await memberWith([]);
    const { token } = await createUserInviteToken({
      tenantId: DEFAULT_TENANT_ID,
      email: INVITEE,
      language: "en",
      roleIds: [],
      asTenantOwner: false,
      invitedBy: member.userId,
      callerEmailsLink: true,
    });

    await expectJoined(token ?? "");
  });
});
