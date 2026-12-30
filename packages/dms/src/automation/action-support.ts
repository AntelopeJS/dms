import { type HTTPResult, IsHTTPResult } from "@antelopejs/interface-api";
import { GetModel } from "@antelopejs/interface-database-decorators";
import { DEFAULT_TENANT_ID } from "@antelopejs/interface-dms/constants";
import { TenantModel } from "@antelopejs/interface-dms/db";
import * as z from "zod";

const READABLE_REFUSALS = new Map([
  [
    "$page.settings.members.error.last_owner",
    "the workspace's last owner cannot lose the owner role",
  ],
  [
    "$page.settings.members.error.last_owner_delete",
    "the workspace or the platform would be left without an owner",
  ],
  [
    "$dms.refusals.tenant.admission_paused",
    "the workspace's admission is paused: its member changes are refused",
  ],
  [
    "$dms.refusals.tenant.member_add_overtaken",
    "another member was being added at the same time: run it again",
  ],
  [
    "$dms.refusals.tenant.membership_edit_overtaken",
    "another member or invitation was being edited at the same time: run it again",
  ],
  [
    "$dms.refusals.tenant.owner_change_overtaken",
    "another member was being removed, or an owner changed, at the same time: run it again",
  ],
  [
    "$dms.refusals.member.unknown_roles",
    'unknown role {roles} in workspace "{tenantId}"',
  ],
  [
    "$dms.refusals.member.not_a_member",
    'user "{userId}" is not a member of workspace "{tenantId}"',
  ],
]);

const keyedRefusal = z.object({
  message: z.string(),
  params: z.record(z.string(), z.union([z.string(), z.number()])).optional(),
});

function fillParams(
  template: string,
  params: Record<string, string | number> = {},
): string {
  return template.replace(/\{(\w+)\}/g, (placeholder, name: string) =>
    Object.hasOwn(params, name) ? String(params[name]) : placeholder,
  );
}

function parsedRefusal(body: string): z.infer<typeof keyedRefusal> {
  try {
    const keyed = keyedRefusal.safeParse(JSON.parse(body));
    return keyed.success ? keyed.data : { message: body };
  } catch {
    return { message: body };
  }
}

/** The tenant an action acts in: its `tenantId` input, else the default one. */
export function actionTenantId(tenantId: string | undefined): string {
  return tenantId?.trim() || DEFAULT_TENANT_ID;
}

/** ISO-8601 text of a stored date, or undefined when absent or invalid. */
export function isoDate(
  value: Date | string | null | undefined,
): string | undefined {
  if (!value) return undefined;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? undefined : date.toISOString();
}

/** Whether a tenant row exists, without opening a model on its instance. */
export async function tenantExists(tenantId: string): Promise<boolean> {
  return Boolean(await GetModel(TenantModel).get(tenantId));
}

/** Fails the step for a tenant that does not exist. */
export async function requireTenant(
  actionId: string,
  tenantId: string,
): Promise<void> {
  if (!(await tenantExists(tenantId)))
    throw new Error(`${actionId}: unknown tenant "${tenantId}"`);
}

function refusalMessage(result: HTTPResult): string {
  const { message, params } = parsedRefusal(result.getBody());
  const readable = READABLE_REFUSALS.get(message);
  return readable
    ? fillParams(readable, params)
    : `${message} (HTTP ${result.getStatus()})`;
}

/**
 * Runs an action body so that what it throws fails the step with a readable
 * message prefixed by the action id: an `HTTPResult` from a shared service
 * would otherwise show as an object.
 */
export async function asStep<T>(
  actionId: string,
  run: () => Promise<T>,
): Promise<T> {
  try {
    return await run();
  } catch (error) {
    if (IsHTTPResult(error))
      throw new Error(`${actionId}: ${refusalMessage(error)}`);
    if (error instanceof Error && !error.message.startsWith(`${actionId}:`))
      throw new Error(`${actionId}: ${error.message}`, { cause: error });
    throw error;
  }
}
