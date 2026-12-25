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
import { captureEmailsInSuite, lastRenderedEmail } from "../helpers/emails";
import { listUserInvitesByEmail } from "../helpers/fixtures";
import { createClient } from "../helpers/http";
import { parseBody } from "../helpers/parse-body";

const HTTP_OK = 200;
const HTTP_BAD_REQUEST = 400;
const INVITEE = "planted@test.local";
const INVITER_ROLE = "invite-sender-inviter";
const RESENDER_ROLE = "invite-sender-resender";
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

async function onPending(
  sender: RegisteredUser,
  action: "link" | "resend",
): Promise<AxiosResponse> {
  const [pending] = await listUserInvitesByEmail(INVITEE);
  const answer = await authorizedClient(sender.accessToken).post(
    pageRoutePath(INVITES_PAGE, `/${pending?._id}/${action}`),
  );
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
        _id: RESENDER_ROLE,
        name: "Resender",
        permissions: ["settings.workspace", "settings.workspace.invites"],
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

    await giveRoles(sender.userId, [RESENDER_ROLE]);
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

  it("follows the member who last resent it or copied its link", async () => {
    await inviteOwner(owner);
    const resender = await memberWith([RESENDER_ROLE]);
    const copied = await onPending(resender, "link");
    const token = tokenOf(parseBody(LinkBody, copied).url);

    await giveRoles(resender.userId, []);
    await expectRefused(token, REVOKED);

    await giveRoles(resender.userId, [RESENDER_ROLE]);
    await expectJoined(token);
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
