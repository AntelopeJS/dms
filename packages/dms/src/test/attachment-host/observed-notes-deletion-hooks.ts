import { GetModel } from "@antelopejs/interface-database-decorators";
import { Hook, RegisterHook } from "@antelopejs/interface-dms/hooks";
import {
  ObservedNoteModel,
  ObservedTenantNoteModel,
} from "./observed-notes-table";

/** The one member whose deletion {@link registerObservedDeletionHooks} writes a row for. */
export const ERASED_MARKER_EMAIL = "audit-erased-marker@test.local";
/** The one workspace whose deletion {@link registerObservedDeletionHooks} writes a row for. */
export const DELETED_MARKER_TENANT = "audit-deleted-marker-workspace";

/**
 * Registers what a module does when a member or a workspace is deleted: it
 * writes an observed row. Every other member and workspace is left alone, so
 * no other suite sees the row.
 */
export function registerObservedDeletionHooks(): void {
  RegisterHook(Hook.USER_DELETED, async ({ email }) => {
    if (email !== ERASED_MARKER_EMAIL) return;
    await GetModel(ObservedNoteModel).insert({ title: "After the member" });
  });
  RegisterHook(Hook.TENANT_DELETED, async (tenantId) => {
    if (tenantId !== DELETED_MARKER_TENANT) return;
    await GetModel(ObservedTenantNoteModel, tenantId).insert({
      title: "After the workspace",
    });
  });
}
