import { GetModuleInfo } from "@antelopejs/interface-core/modules";
import { GetModel } from "@antelopejs/interface-database-decorators";
import {
  AI_ACT_PERMISSION_ID,
  AI_READ_PERMISSION_ID,
  type AiConfig,
  type MemberAiCredential,
  type MemberAiState,
} from "@antelopejs/interface-dms/ai";
import { UserModel } from "@antelopejs/interface-dms/auth/db";
import { RoleModel, TenantMemberModel } from "@antelopejs/interface-dms/db";
import { loadMemberPermissions } from "@antelopejs/interface-dms/internal/member-permissions";
import { HasPermission } from "@antelopejs/interface-dms/permissions";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { z } from "zod";
import { aiConfig } from "../../config";
import { memberAiSubscription, readMemberAiCredential } from "./ai-credentials";
import { belongsToTenant } from "../dms-auth/member-tokens";

const ASSISTANT_PACKAGE = "@antelopejs/dms-assistant";
const ManifestSchema = z.looseObject({ name: z.string() });
const assistantModules = new Map<string, Promise<boolean>>();

export function GetAiConfig(): AiConfig {
  return aiConfig();
}

async function permissionsOf(
  userId: string,
  tenantId: string,
): Promise<Set<string> | undefined> {
  const user = await GetModel(UserModel).get(userId);
  if (user === undefined) return undefined;
  return loadMemberPermissions(user, tenantId, {
    memberModel: GetModel(TenantMemberModel, tenantId),
    roleModel: GetModel(RoleModel, tenantId),
  });
}

export async function GetMemberAiState(
  userId: string,
  tenantId: string,
): Promise<MemberAiState> {
  const config = aiConfig();
  const permissions = await permissionsOf(userId, tenantId);
  const [mayRead, mayAct, subscription] = await Promise.all([
    !!permissions && HasPermission(permissions, AI_READ_PERMISSION_ID),
    !!permissions && HasPermission(permissions, AI_ACT_PERMISSION_ID),
    memberAiSubscription(userId),
  ]);
  return {
    read: mayRead ? config.analyst : false,
    act: config.actions && config.analyst === "data" && mayAct,
    subscription: config.subscription,
    linked: subscription?.provider,
  };
}

/** The `name` of the package a loaded module runs, or `undefined` when it is not loaded or has none. */
async function packageNameOf(moduleId: string): Promise<string | undefined> {
  try {
    const { localPath } = await GetModuleInfo(moduleId);
    const manifest = ManifestSchema.safeParse(
      JSON.parse(await readFile(join(localPath, "package.json"), "utf8")),
    );
    return manifest.success ? manifest.data.name : undefined;
  } catch {
    return undefined;
  }
}

function isAssistant(
  callerModule: string,
  nameOf: typeof packageNameOf,
): Promise<boolean> {
  let known = assistantModules.get(callerModule);
  if (known === undefined) {
    known = nameOf(callerModule).then((name) => name === ASSISTANT_PACKAGE);
    assistantModules.set(callerModule, known);
  }
  return known;
}

/**
 * Answers {@link internal.ReadMemberAiCredential}; `nameOf` resolves the package
 * name of the calling module.
 *
 * @throws Error unless `callerModule` is the dms-assistant module
 */
export async function readCredentialForCaller(
  callerModule: string | undefined,
  userId: string,
  tenantId: string,
  nameOf: typeof packageNameOf = packageNameOf,
): Promise<MemberAiCredential | undefined> {
  if (
    callerModule === undefined ||
    !(await isAssistant(callerModule, nameOf))
  ) {
    throw new Error(
      `Only the ${ASSISTANT_PACKAGE} module reads a member's AI credential.`,
    );
  }
  if (aiConfig().subscription !== "member") return undefined;
  const user = await GetModel(UserModel).get(userId);
  if (user === undefined || !(await belongsToTenant(user, tenantId))) {
    return undefined;
  }
  return readMemberAiCredential(userId);
}

export namespace internal {
  export function ReadMemberAiCredential(
    callerModule: string | undefined,
    userId: string,
    tenantId: string,
  ): Promise<MemberAiCredential | undefined> {
    return readCredentialForCaller(callerModule, userId, tenantId);
  }
}
