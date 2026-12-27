import { HTTPResult, IsHTTPResult } from "@antelopejs/interface-api";
import { GetModel } from "@antelopejs/interface-database-decorators";
import { TenantMemberModel } from "@antelopejs/interface-dms/db";
import type { InviteExtensionPayloads } from "@antelopejs/interface-dms/invite-extensions";
import {
  type InviteEmailDelivery,
  type InviteUserToTenantOptions,
  inviteUserToTenant,
} from "@antelopejs/interface-dms/invites";
import { UserModel } from "@antelopejs/interface-dms/auth/db";
import { Logging } from "@antelopejs/interface-core/logging";
import {
  type MemberInvitePayload,
  resolveInviteeNameParts,
  uniqueInviteEmails,
} from "../../../validation";
import { getAuthConfig } from "../../../config";
import { takeInviteEmail, TOO_MANY_INVITE_EMAILS } from "./invite-email-limit";
import * as z from "zod";

/** What happened to one address of an invite request. */
export type InviteOutcome = "invited" | "added" | "already_member" | "failed";

const keyedRefusalSchema = z.object({
  message: z.string().min(1),
  params: z
    .record(z.string(), z.union([z.string(), z.number(), z.boolean()]))
    .optional(),
});

/** A refusal's translation key with the params its sentence reads. */
export type KeyedRefusal = z.infer<typeof keyedRefusalSchema>;

export interface InviteEmailResult {
  email: string;
  outcome: InviteOutcome;
  /** The translation key, alone or with its params, explaining a `failed` outcome. */
  message?: string | KeyedRefusal;
  /** Whether the email of an `invited` address left. */
  emailDelivery?: InviteEmailDelivery;
}

/** Who sends the invitations and into which tenant. */
export interface InviteBatchSender {
  tenantId: string;
  userId: string;
  name: string;
  /** Id of the permission that lets them invite. */
  permissionId?: string;
}

const HTTP_CONFLICT = 409;
const HTTP_INTERNAL_ERROR = 500;
const INVITE_FAILED_MESSAGE = "$page.settings.members.invite.failed";
const ALREADY_MEMBER_MESSAGE = "$page.settings.members.invite.already_member";
const INVITE_EMAILS_FIELD = "emails";
const JSON_CONTENT_TYPE = "application/json";

function failureMessage(error: HTTPResult): string | KeyedRefusal {
  if (error.getStatus() >= HTTP_INTERNAL_ERROR) return INVITE_FAILED_MESSAGE;
  const body = error.getBody();
  if (!error.getContentType().startsWith(JSON_CONTENT_TYPE))
    return body || INVITE_FAILED_MESSAGE;
  return keyedRefusalOf(body) ?? INVITE_FAILED_MESSAGE;
}

function keyedRefusalOf(json: string): KeyedRefusal | undefined {
  try {
    const refusal = keyedRefusalSchema.safeParse(JSON.parse(json));
    return refusal.success ? refusal.data : undefined;
  } catch {
    return undefined;
  }
}

async function isAlreadyMember(
  tenantId: string,
  email: string,
): Promise<boolean> {
  const existingUser = await GetModel(UserModel).getByEmail(email);
  if (!existingUser) return false;
  const member = await GetModel(TenantMemberModel, tenantId).getByUser(
    existingUser._id,
  );
  return !!member;
}

function buildInviteOptions(
  payload: MemberInvitePayload,
  sender: InviteBatchSender,
  extensions: InviteExtensionPayloads | undefined,
): Omit<InviteUserToTenantOptions, "email"> {
  const names =
    payload.emails.length === 1 ? resolveInviteeNameParts(payload) : {};
  return {
    tenantId: sender.tenantId,
    firstname: names.firstname,
    lastname: names.lastname,
    language: payload.language,
    roleIds: payload.roles ?? [],
    asTenantOwner: payload.asTenantOwner,
    requireAcceptance: getAuthConfig().requireInviteAcceptance,
    sendEmail: true,
    awaitEmailDelivery: true,
    inviterName: sender.name,
    invitedBy: sender.userId,
    senderPermission: sender.permissionId,
    extensions,
  };
}

async function inviteOne(
  email: string,
  senderId: string,
  options: Omit<InviteUserToTenantOptions, "email">,
): Promise<InviteEmailResult> {
  if (await isAlreadyMember(options.tenantId, email)) {
    return { email, outcome: "already_member" };
  }
  if (!takeInviteEmail(senderId, email)) {
    return { email, outcome: "failed", message: TOO_MANY_INVITE_EMAILS };
  }
  try {
    const result = await inviteUserToTenant({ ...options, email });
    if (result.kind === "added") return { email, outcome: result.kind };
    return { email, outcome: result.kind, emailDelivery: result.emailDelivery };
  } catch (error) {
    Logging.Warn(`[dms] invitation to "${email}" was refused:`, error);
    return {
      email,
      outcome: "failed",
      message: IsHTTPResult(error)
        ? failureMessage(error)
        : INVITE_FAILED_MESSAGE,
    };
  }
}

/**
 * Invite every address of the request with the same roles, one after the
 * other: a module refusing one of them (a seat limit reached halfway, say)
 * must see the invitations already created before it.
 *
 * @returns One result per distinct address, in the order typed
 */
export async function inviteMembers(
  payload: MemberInvitePayload,
  sender: InviteBatchSender,
  extensions: InviteExtensionPayloads | undefined,
): Promise<InviteEmailResult[]> {
  const options = buildInviteOptions(payload, sender, extensions);
  const results: InviteEmailResult[] = [];
  for (const email of uniqueInviteEmails(payload.emails)) {
    results.push(await inviteOne(email, sender.userId, options));
  }
  return results;
}

const SUCCESSFUL_OUTCOMES = new Set<InviteOutcome>(["invited", "added"]);

/** Addresses of a batch that became a member or a pending invitation. */
export function countSuccessfulInvites(results: InviteEmailResult[]): number {
  return results.filter((result) => SUCCESSFUL_OUTCOMES.has(result.outcome))
    .length;
}

/** Whether an invitation of the batch was created without its email. */
export function hasUndeliveredInviteEmail(
  results: InviteEmailResult[],
): boolean {
  return results.some((result) => result.emailDelivery === "failed");
}

/** A toast the invite form shows next to its success one. */
export interface MemberInviteNotice {
  color: "warning";
  title: string;
  description: string;
  params: { sent: number; count: number };
}

/** The partial-success toast of a batch where some addresses were skipped. */
export function inviteNotice(
  results: InviteEmailResult[],
): MemberInviteNotice | undefined {
  const sent = countSuccessfulInvites(results);
  const skipped = results.length - sent;
  if (skipped === 0) return undefined;
  return {
    color: "warning",
    title: "$page.settings.members.invite.partial_title",
    description: "$page.settings.members.invite.partial_description",
    params: { sent, count: skipped },
  };
}

/**
 * A refusal of the invite form's `emails` field, naming the addresses it
 * refuses: the form shows it under the field and marks those addresses.
 */
export type InviteEmailsFailure = {
  message: string;
  field: typeof INVITE_EMAILS_FIELD;
  values: string[];
};

/**
 * The error a request answers with when none of its addresses went through:
 * the one of its first refused address, else "already a member", tied to the
 * addresses field.
 */
export function batchFailure(results: InviteEmailResult[]): HTTPResult {
  const failed = results.find((result) => result.outcome === "failed");
  if (failed?.message) return new HTTPResult(HTTP_CONFLICT, failed.message);
  const body: InviteEmailsFailure = {
    message: ALREADY_MEMBER_MESSAGE,
    field: INVITE_EMAILS_FIELD,
    values: results
      .filter((result) => result.outcome === "already_member")
      .map((result) => result.email),
  };
  return new HTTPResult(HTTP_CONFLICT, body);
}
