import { answerOncePerRequest } from "./request-access";
import {
  internal as interfaceInternal,
  type PermissionsResolverContext,
  type PermissionsResolverInfo,
} from "@antelopejs/interface-dms/permissions-resolver";

const resolvers: PermissionsResolverInfo[] = [];

export namespace internal {
  export const RegisterPermissionsResolver = {
    register: (info: PermissionsResolverInfo): void => {
      const existingIndex = resolvers.findIndex((r) => r.id === info.id);
      if (existingIndex >= 0) {
        resolvers[existingIndex] = info;
      } else {
        resolvers.push(info);
      }
      resolvers.sort((a, b) => a.order - b.order);
    },
    unregister: (info: PermissionsResolverInfo): void => {
      const index = resolvers.findIndex((resolver) =>
        interfaceInternal.resolverIdentity.isSame(resolver, info),
      );
      if (index >= 0) resolvers.splice(index, 1);
    },
  };
}

async function runResolvers(
  userId: string,
  tenantId: string,
  basePermissions: Set<string>,
  context: PermissionsResolverContext,
): Promise<Set<string>> {
  let current = basePermissions;
  for (const resolver of resolvers.slice()) {
    current = await resolver.resolver(userId, tenantId, current, context);
  }
  return current;
}

export async function ApplyPermissionsResolvers(
  userId: string,
  tenantId: string,
  basePermissions: Set<string>,
  context: PermissionsResolverContext,
): Promise<Set<string>> {
  const isMembersOwnSet = Object.keys(context).length === 0;
  if (!isMembersOwnSet) {
    return runResolvers(userId, tenantId, basePermissions, context);
  }
  const base = new Set(basePermissions);
  return answerOncePerRequest(
    ({ permissions }) => permissions,
    [userId, tenantId, ...base],
    () => runResolvers(userId, tenantId, base, context),
    (permissions) => new Set(permissions),
  );
}
