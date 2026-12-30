import { isRoleRow, listOf, stringsIn } from "../../rows.mjs";
import { invite, PAGES_API, ROLES, SIGNED_IN, signupLink } from "../settings-members/steps.mjs";

/**
 * @typedef {import("@antelopejs/dms/e2e").Ctx} Ctx
 * @typedef {import("@antelopejs/dms/e2e").Tab} Tab
 * @typedef {import("../../rows.mjs").RoleRow} RoleRow
 */

/** Orders strings by UTF-16 code unit, the order `sort()` uses with no comparator. */
export function byCodeUnit(left, right) {
  if (left < right) return -1;
  return left > right ? 1 : 0;
}

export const EXPORT_PERMISSION = "playground.reports.export";
/** The permission a role made in the editor starts with. */
export const AI_READ_PERMISSION = "mcp.read";
export const PLAYGROUND_ONLY = ["settings", "settings.workspace", "settings.workspace.playground", "settings.workspace.playground.form"];
/** The editor's or the list's permission count, whatever total the registered pages give. */
export function permissionCount(/** @type {number} */ count, /** @type {"selected" | "permissions"} */ unit) {
  return new RegExp(`\\b${count} of [1-9]\\d* ${unit}\\b`);
}
export const TOTAL_PERMISSIONS = /\bAll [1-9]\d* · locked\b/;
export const LONG_NAME = "x".repeat(81);

/**
 * @param {Ctx} ctx
 * @param {string} label
 * @returns {Promise<RoleRow[]>}
 */
export async function storedRoles(ctx, label) {
  const answer = await ctx.api(label, { method: "GET", path: "/api/tables/roles/list" });
  return listOf(answer.body, isRoleRow);
}

export async function openRoles(/** @type {Tab} */ tab) {
  await tab.goto(ROLES);
  await tab.visible({ role: "heading", name: "Roles", exact: true });
}

/**
 * @param {Tab} tab
 * @param {string} name
 * @param {...string} permissionLabels
 */
export async function newRole(tab, name, ...permissionLabels) {
  await tab.click({ role: "button", name: "New role" });
  await tab.fill({ role: "textbox", name: "Role name*" }, name);
  for (const label of permissionLabels) await tab.click({ role: "checkbox", name: label, exact: true });
}

export async function selectRole(/** @type {Tab} */ tab, /** @type {string | RegExp} */ name) {
  await tab.click({ role: "option", name });
}

export async function acceptInvitation(/** @type {Ctx} */ ctx, /** @type {string} */ link, /** @type {string} */ name, /** @type {string} */ password) {
  const tab = await ctx.tab("anon", "invitee");
  await tab.goto(link);
  await tab.fill({ role: "textbox", name: "First and last name" }, name);
  await tab.fill({ role: "textbox", name: "Password" }, password);
  await tab.click({ role: "button", name: "Create my account" });
  await ctx.verify(`${name} is signed in after accepting`, [tab.at(SIGNED_IN)], { critical: true });
  return tab;
}

/** Invites a member with `roleName` and returns them signed in on their own tab. */
export async function joinedMember(/** @type {Ctx} */ ctx, /** @type {Tab} */ admin, /** @type {string} */ firstName, /** @type {string} */ roleName) {
  const email = ctx.email(firstName.toLowerCase());
  const password = ctx.password();
  await invite(admin, email, roleName);
  const tab = await acceptInvitation(ctx, await signupLink(ctx, email), firstName, password);
  ctx.addAccount(firstName.toLowerCase(), { email, password });
  return { email, password, tab };
}

export async function previewHidden(/** @type {Ctx} */ ctx, /** @type {string} */ label, /** @type {string[]} */ permissions, /** @type {string} */ path) {
  const answer = await ctx.api(label, {
    method: "POST",
    path: `${PAGES_API}/roles/preview`,
    body: { permissions, path },
  });
  return { answer, hidden: stringsIn(answer.body, "hiddenEntries") };
}
