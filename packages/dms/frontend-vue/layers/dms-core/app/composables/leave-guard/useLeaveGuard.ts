import type {
  LeaveGuardCallback,
  LeaveGuardRegistry,
  UseLeaveGuardReturn,
} from "./types";

const registry: LeaveGuardRegistry = new Map();
let nextGuardId = 0;

export const useLeaveGuard = (): UseLeaveGuardReturn => {
  function addGuard(
    containerId: string,
    callback: LeaveGuardCallback,
  ): () => void {
    if (import.meta.env.SSR) return () => {};
    const id = String(++nextGuardId);
    const guards = registry.get(containerId) ?? [];
    registry.set(containerId, [...guards, { id, callback }]);
    return () => removeGuard(containerId, id);
  }

  function removeGuard(containerId: string, guardId: string): void {
    if (import.meta.env.SSR) return;
    const guards = registry.get(containerId);
    if (!guards) return;
    const remaining = guards.filter((entry) => entry.id !== guardId);
    if (remaining.length === 0) registry.delete(containerId);
    else registry.set(containerId, remaining);
  }

  async function executeGuards(containerId: string): Promise<boolean> {
    if (import.meta.env.SSR) return true;
    const guards = registry.get(containerId);
    if (!guards) return true;
    for (const guard of guards) {
      try {
        if ((await guard.callback()) === false) return false;
      } catch {
        return false;
      }
    }
    return true;
  }

  function clearGuards(containerId: string): void {
    if (import.meta.env.SSR) return;
    registry.delete(containerId);
  }

  return { addGuard, removeGuard, executeGuards, clearGuards };
};
