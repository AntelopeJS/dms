import { randomUUID } from "node:crypto";
import { GetModel } from "@antelopejs/interface-database-decorators";
import { SystemStateModel } from "../../db";
import { DEFAULT_TENANT_ID } from "@antelopejs/interface-dms/constants";
import { UserInviteModel } from "@antelopejs/interface-dms/db/models";
import { hashInviteToken } from "@antelopejs/interface-dms/db/internal/invite-token";
import type { UserInvite } from "@antelopejs/interface-dms/db/tables/user_invites.table";
import { UserModel } from "@antelopejs/interface-dms/auth/db/models";
import type { User } from "@antelopejs/interface-dms/auth/db/tables/users.table";

const MILLISECONDS_IN_HOUR = 3_600_000;

export interface UserInviteSeed {
  email: string;
  roles_ids?: string[];
  language?: string;
  owner?: boolean;
  lifetimeMs?: number;
  /** Emailed unless set; `undefined` stores no mark, as before it existed. */
  isLinkEmailed?: boolean;
}

export interface SeededUserInvite {
  token: string;
  email: string;
}

/**
 * Seed a `user_invites` row for the default tenant and return its token.
 * Uses the in-process DMS models so the row is encoded/located exactly like
 * an invite created through the application.
 */
export async function seedUserInvite(
  invite: UserInviteSeed,
): Promise<SeededUserInvite> {
  const { isLinkEmailed } = { isLinkEmailed: true, ...invite };
  const token = randomUUID();
  const model = GetModel(UserInviteModel, DEFAULT_TENANT_ID);
  await model.insert({
    email: invite.email,
    roles_ids: invite.roles_ids ?? [],
    language: invite.language ?? "en",
    token: hashInviteToken(token),
    asTenantOwner: invite.owner ?? false,
    isLinkEmailed,
    expiresAt: new Date(
      Date.now() + (invite.lifetimeMs ?? MILLISECONDS_IN_HOUR),
    ),
  });
  return { token, email: invite.email };
}

export async function findUserByEmail(email: string): Promise<User> {
  const user = await GetModel(UserModel).getByEmail(email);
  if (!user) {
    throw new Error(`User not found: ${email}`);
  }
  return user;
}

export async function updateUserByEmail(
  email: string,
  update: Partial<User>,
): Promise<void> {
  const model = GetModel(UserModel);
  const user = await model.getByEmail(email);
  if (!user) {
    throw new Error(`User not found: ${email}`);
  }

  await model.update(Object.assign(user, update));
}

export interface GeneralSettingsSeed {
  has_onboarded?: boolean;
}

/**
 * Set the singleton system-state row (replaces the legacy general_settings
 * store). Only `has_onboarded` survives in the current schema.
 */
export async function seedGeneralSettings(
  overrides: GeneralSettingsSeed = {},
): Promise<void> {
  const model = GetModel(SystemStateModel);
  const current = await model.getConfig();
  await model.updateConfig(
    Object.assign({}, current, {
      has_onboarded: overrides.has_onboarded ?? false,
      updatedAt: new Date(),
    }),
  );
}

export async function getGeneralSettings() {
  const config = await GetModel(SystemStateModel).getConfig();
  return config ?? null;
}

export async function listUserInvitesByEmail(
  email: string,
): Promise<UserInvite[]> {
  const invites = await GetModel(UserInviteModel, DEFAULT_TENANT_ID).getAll();
  return invites.filter((invite) => invite.email === email);
}

/** Rewrites an account as a provider sign-up writes it: `password: null`. */
export async function dropPassword(userId: string): Promise<void> {
  const model = GetModel(UserModel);
  const user = await model.get(userId);
  if (!user) throw new Error(`User not found: ${userId}`);
  const { _id, email, name, authKey, language, owner, isValidated } = user;
  await model.delete(userId);
  await model.insert({
    _id,
    email,
    name,
    authKey,
    language,
    owner,
    isValidated,
    password: null,
  });
}
