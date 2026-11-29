import { Logging } from "@antelopejs/interface-core/logging";
import type { RoleDeclaration } from "@antelopejs/interface-dms/roles";

const declarations = new Map<string, RoleDeclaration>();
const listeners = new Set<() => void>();

/** A plain copy: the declaration a module hands over is a view of its own context. */
function copyOf(role: RoleDeclaration): RoleDeclaration {
  return {
    key: role.key,
    name: role.name,
    description: role.description,
    grants: role.grants.map((grant) => ({
      pattern: grant.pattern,
      access: grant.access,
      except: grant.except ? [...grant.except] : undefined,
    })),
  };
}

function changed(): void {
  for (const listener of listeners) listener();
}

export namespace internal {
  export const DeclareRole = {
    register: (key: string, role: RoleDeclaration): void => {
      if (declarations.has(key))
        Logging.Warn(
          `[dms] the role "${key}" is declared by two modules: the later declaration replaces the earlier`,
        );
      declarations.set(key, copyOf(role));
      changed();
    },
    unregister: (key: string): void => {
      if (declarations.delete(key)) changed();
    },
  };
}

/** The roles modules declare right now, in declaration order. */
export function listRoleDeclarations(): RoleDeclaration[] {
  return [...declarations.values()];
}

/** Calls `listener` whenever a declaration is added, replaced or withdrawn; returns the call removing it. */
export function onRoleDeclarationsChanged(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
