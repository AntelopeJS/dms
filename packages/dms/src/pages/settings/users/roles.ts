import {
  Context,
  Get,
  JSONBody,
  Parameter,
  Post,
  Put,
  type RequestContext,
} from "@antelopejs/interface-api";
import { assert } from "@antelopejs/interface-api-util";
import { GetMetadata } from "@antelopejs/interface-core";
import { RegisterDataController } from "@antelopejs/interface-data-api";
import { GetModel } from "@antelopejs/interface-database-decorators";
import type { User } from "@antelopejs/interface-dms/auth/db";
import type { JsonValue } from "@antelopejs/interface-dms/json";
import {
  rolePermissionsSchema,
  withRequiredPermissions,
} from "@antelopejs/interface-dms/internal/permission-requirements";
import {
  type ConfirmDialogSerialized,
  TableViewMeta,
  type TableViewOptionsSerialized,
} from "@antelopejs/interface-dms/base/table-view";
import { requireAuthorizedRequestUser } from "@antelopejs/interface-dms/base/table-view/internal/auth";
import { registerTableViewActions } from "@antelopejs/interface-dms/base/table-view/internal/factory-helpers";
import {
  type Action,
  ComponentBuilder,
} from "@antelopejs/interface-dms/component";
import { roleSettingDataAPI } from "@antelopejs/interface-dms/data-controllers/roles";
import { RoleModel, TenantMemberModel } from "@antelopejs/interface-dms/db";
import { AuthUserWithPermission } from "@antelopejs/interface-dms/guards";
import {
  PageController,
  RegisterPage,
  workspaceSettingsCategory,
} from "@antelopejs/interface-dms/page";
import {
  GetEffectiveUserPermissions,
  GetPermission,
  GetPermissions,
  HasPermission,
} from "@antelopejs/interface-dms/permissions";
import { getRequestTenantId } from "@antelopejs/interface-dms/request-tenant";
import { isString } from "@antelopejs/interface-dms/utils/internal/type-check";
import {
  type PermissionPreviewGrants,
  type PermissionPreviewPage,
  type PreviewPageLossCheck,
  notifyMenuAccessChanged,
  resolvePermissionPreviewAccess,
  resolvePreviewPermissions,
} from "../../../implementations/dms/page";
import { notifyRolePermissionsChanged } from "../../../hooks";
import { haveSameMembers } from "../../../utils";
import {
  roleDuplicateSchema,
  roleEditorSchema,
  rolePreviewSchema,
  validateFields,
} from "../../../validation";
import type {
  RoleEditorCapabilities,
  RoleEditorPermissionNode,
  RolesOverview,
} from "./role-editor";
import {
  assertGrantable,
  assertNameAvailable,
  createRole,
  duplicateRole,
  listRoleHolderIds,
  loadRoleDeleteConfirm,
  loadRoleEditorTree,
  loadRolesOverview,
  prepareRoleDeletion,
  type RoleEditorActor,
  updateRole,
} from "./role-editor-store";
import { declarePermissionWarning } from "./permission-warnings";
import {
  classifyRoleBlocks,
  collectPreviewLayout,
  countOutOfScope,
  listPermissionChildren,
  listPreviewPermissionIds,
  losesOnPreviewPage,
  type RolePreviewBlock,
  type RolePreviewResult,
  sanitizePreviewPermissions,
} from "./role-preview";
import { fireAndForget } from "@antelopejs/interface-dms/utils/fire-and-forget";

RegisterDataController()(roleSettingDataAPI);

const ROLES_EDITOR_COMPONENT_NAME = "DmsSettingsRoles";

/** Id of a role created or copied by the roles editor. */
export interface CreatedRole {
  id: string;
}

/**
 * The roles editor, mounted as the page's `table` and standing in for a
 * TableView over `roleSettingDataAPI`: it declares a table's actions, so the
 * grantable ids stay `settings.workspace.roles.table.{list,add,edit,…}` and roles
 * saved before the editor keep granting the same rights.
 */
export const rolesEditor = new ComponentBuilder<TableViewOptionsSerialized>(
  ROLES_EDITOR_COMPONENT_NAME,
).meta({ name: "$page.settings.roles.table.caption", icon: "i-ph-key" });

registerTableViewActions(rolesEditor, {
  hasNewForm: true,
  hasEditForm: true,
  hasViewForm: true,
  hasDeleteEndpoint: true,
  archiveMode: false,
  isExportEnabled: true,

  formsArePages: false,
});

const rolesMeta = GetMetadata(roleSettingDataAPI, TableViewMeta);
rolesMeta.addComponentBuilder(rolesEditor);

/** A row's `permissions`; undefined when they are not a list of ids a role may hold. */
function parsePermissionList(
  value: JsonValue | undefined,
): string[] | undefined {
  return rolePermissionsSchema.safeParse(value).data;
}

/**
 * Refuses a write through the roles table routes that grants `*` or what the
 * caller does not hold, as the editor routes do. A body whose `permissions`
 * are not a list of ids a role may hold is left to the route's validation.
 */
async function assertTableGrant(
  ctx: RequestContext,
  permissions: string[] | undefined,
  kept?: string[],
): Promise<void> {
  if (!permissions) return;
  await assertGrantable(
    await resolveActor(ctx, requireAuthorizedRequestUser(ctx)),
    await withRequiredPermissions(permissions),
    kept,
  );
}

/** Refuses a write through the roles table routes that takes another role's name. */
async function assertTableName(
  ctx: RequestContext,
  { name }: RoleRow,
  current: RoleRow = {},
): Promise<void> {
  if (!isString(name)) return;
  await assertNameAvailable(
    getRequestTenantId(ctx),
    name,
    isString(current._id) ? current._id : undefined,
  );
}

/** A role row or a write to one, as the table routes hand it to a guard. */
type RoleRow = Record<string, JsonValue | undefined>;

/** The permission ids a role row holds, `*` included. */
function storedPermissions({ permissions }: RoleRow): string[] {
  return Array.isArray(permissions) ? permissions.filter(isString) : [];
}

/**
 * Has the holders of `role` read their menu again, and tells the other owners
 * that `user` changed its permissions.
 */
async function announcePermissionsChange(
  tenantId: string,
  role: { id: string; name: string },
  user: User,
): Promise<void> {
  notifyMenuAccessChanged(tenantId, await listRoleHolderIds(tenantId, role.id));
  fireAndForget(
    notifyRolePermissionsChanged({
      tenantId,
      roleId: role.id,
      roleName: role.name,
      actor: { id: user._id, name: user.name || user.email },
    }),
    "role permissions change notification",
  );
}

rolesMeta.setControllerGuards({
  new: async (ctx, { body }: { body: RoleRow }) => {
    await assertTableGrant(ctx, parsePermissionList(body.permissions));
    await assertTableName(ctx, body);
  },
  edit: async (
    ctx,
    { id, body, current }: { id: string; body: RoleRow; current: RoleRow },
  ) => {
    await assertTableGrant(
      ctx,
      parsePermissionList(body.permissions),
      parsePermissionList(current.permissions),
    );
    await assertTableName(ctx, body, current);
    return async (written: RoleRow) => {
      if (
        haveSameMembers(storedPermissions(current), storedPermissions(written))
      )
        return;
      await announcePermissionsChange(
        getRequestTenantId(ctx),
        { id, name: isString(written.name) ? written.name : "" },
        requireAuthorizedRequestUser(ctx),
      );
    };
  },
  delete: async (ctx, { ids, values }) =>
    prepareRoleDeletion(
      getRequestTenantId(ctx),
      ids,
      values,
      values ? requireAuthorizedRequestUser(ctx)._id : undefined,
    ),
});

function requireEditorAction(id: string): Action {
  const action = rolesEditor.getAction(id);
  if (!action) {
    throw new Error(`Roles editor is expected to register a '${id}' action`);
  }
  return action;
}

const listAction = requireEditorAction("list");
const addAction = requireEditorAction("add");
const editAction = requireEditorAction("edit");
const deleteAction = requireEditorAction("delete");

declarePermissionWarning(editAction, "$page.settings.roles.warning.roles");
declarePermissionWarning(addAction, "$page.settings.roles.warning.roles_add");
declarePermissionWarning(
  deleteAction,
  "$page.settings.roles.warning.roles_delete",
);

async function resolveActor(
  ctx: RequestContext,
  user: User,
): Promise<RoleEditorActor> {
  const tenantId = getRequestTenantId(ctx);
  const member = await GetModel(TenantMemberModel, tenantId).getByUser(
    user._id,
  );
  const permissions = await GetEffectiveUserPermissions(
    user,
    tenantId,
    member?.roleIds ?? [],
    GetModel(RoleModel, tenantId),
  );
  return { tenantId, permissions };
}

async function holdsAction(
  actor: RoleEditorActor,
  action: Action,
): Promise<boolean> {
  const { permissionId } = action;
  return !permissionId || HasPermission(actor.permissions, permissionId);
}

const OWNER_ROW = 1;
const HTTP_FORBIDDEN = 403;

rolesEditor.navBadge({
  count: async (ctx, user) => {
    const actor = await resolveActor(ctx, user);
    assert(
      await holdsAction(actor, listAction),
      HTTP_FORBIDDEN,
      "error.forbidden",
    );
    const roles = GetModel(RoleModel, actor.tenantId).table;
    return (await roles.count().run()) + OWNER_ROW;
  },
});

async function resolveCapabilities(
  actor: RoleEditorActor,
): Promise<RoleEditorCapabilities> {
  const [canAdd, canEdit, canDelete] = await Promise.all(
    [addAction, editAction, deleteAction].map((action) =>
      holdsAction(actor, action),
    ),
  );
  return { canAdd, canEdit, canDelete };
}

/** The ids of `ids` that a permission set grants, as `HasPermission` decides. */
async function grantedAmong(
  permissions: Set<string>,
  ids: Iterable<string>,
): Promise<Set<string>> {
  const unique = [...new Set(ids)];
  const held = await Promise.all(
    unique.map((id) => HasPermission(permissions, id)),
  );
  return new Set(unique.filter((_, index) => held[index]));
}

async function previewTitleOf(permissionId: string): Promise<string> {
  const permission = await GetPermission(permissionId);
  return permission?.title ?? permissionId.split(".").at(-1) ?? permissionId;
}

/**
 * What a permission set changes on the blocks of a page the viewer is served:
 * the same reading for the previewed page and for every page of the menu.
 *
 * @param titleOf Title of a withheld action; its id when omitted.
 */
async function classifyPagePreview(
  page: PermissionPreviewPage,
  grants: PermissionPreviewGrants,
  titleOf?: (permissionIds: string[]) => Promise<(id: string) => string>,
): Promise<Record<string, RolePreviewBlock>> {
  const tree = await GetPermissions();
  const nodes = page.filtersComponents
    ? collectPreviewLayout(page.components, page.pagePermissionId, (id) =>
        listPermissionChildren(tree, id),
      )
    : [];
  const ids = listPreviewPermissionIds(nodes);
  const [real, granted, universal, title] = await Promise.all([
    grantedAmong(grants.real, ids),
    grantedAmong(grants.preview, ids),
    grantedAmong(new Set(), ids),
    titleOf?.(ids),
  ]);
  return classifyRoleBlocks(
    nodes,
    { real, preview: granted, universal },
    page.hiddenInPreview,
    title,
  );
}

async function loadPreviewTitles(
  ids: string[],
): Promise<(id: string) => string> {
  const titles = new Map(
    await Promise.all(
      ids.map(async (id) => [id, await previewTitleOf(id)] as const),
    ),
  );
  return (id) => titles.get(id) ?? id;
}

/**
 * Whether the previewed role loses anything on a page of the menu it can
 * open, read like the previewed page. One function for every request, so the
 * answers are cached per viewer and permission set.
 */
const pageLosesInPreview: PreviewPageLossCheck = async (page, grants) => {
  if (losesOnPreviewPage({}, page.hiddenHeaderActions)) return true;
  return losesOnPreviewPage(await classifyPagePreview(page, grants), []);
};

/**
 * What a role's permissions would change on the menu and on one page, for the
 * viewer previewing it. Read-only: the session keeps its own permissions, and
 * only what the viewer is already served is ever compared.
 */
async function previewRole(
  ctx: RequestContext,
  user: User,
  rolePermissions: string[],
  path: string | undefined,
): Promise<RolePreviewResult> {
  const actor = await resolveActor(ctx, user);
  const preview = await resolvePreviewPermissions(
    user._id,
    actor.tenantId,
    sanitizePreviewPermissions(rolePermissions),
  );
  const access = await resolvePermissionPreviewAccess({
    path,
    user,
    memberModel: GetModel(TenantMemberModel, actor.tenantId),
    roleModel: GetModel(RoleModel, actor.tenantId),
    tenantId: actor.tenantId,
    previewPermissions: preview,
    pageLoses: pageLosesInPreview,
  });
  const realInPreview = await grantedAmong(actor.permissions, preview);
  const outOfScope = countOutOfScope(preview, (id) => realInPreview.has(id));
  const { page } = access;
  const menu = {
    hiddenEntries: access.hiddenEntries,
    partialEntries: access.partialEntries,
    hiddenQuickActions: access.hiddenQuickActions,
    outOfScope,
  };
  if (!page) {
    return { ...menu, page: null, blocks: {}, hiddenHeaderActions: [] };
  }
  return {
    ...menu,
    page: {
      fullId: page.fullId,
      displayName: page.displayName,
      hidden: page.hiddenInPreview,
    },
    blocks: await classifyPagePreview(
      page,
      { real: actor.permissions, preview },
      loadPreviewTitles,
    ),
    hiddenHeaderActions: page.hiddenHeaderActions,
  };
}

@RegisterPage()
export class RolesSettingsController extends PageController("roles", {
  displayName: "$menu.roles",
  category: workspaceSettingsCategory,
  icon: "i-ph-key",
  order: 3,
  description: "$page.settings.description.roles",
}) {
  static table = rolesEditor;

  /**
   * Roles with their member, invitation and permission counts, the tenant
   * owners and what the signed-in user may change.
   */
  @Get("overview")
  async getOverview(
    @Context() ctx: RequestContext,
    @AuthUserWithPermission(listAction) user: User,
  ): Promise<RolesOverview> {
    const actor = await resolveActor(ctx, user);
    return loadRolesOverview(actor, await resolveCapabilities(actor));
  }

  /** Permission tree of the editor, with descriptions and dependencies. */
  @Get("editor-tree")
  async getEditorTree(
    @AuthUserWithPermission(listAction) _user: User,
  ): Promise<RoleEditorPermissionNode[]> {
    return loadRoleEditorTree();
  }

  /**
   * Preview a role — its unsaved edits included — on the menu and on one
   * page. Guarded like saving a role: only who may edit roles may look at the
   * dashboard through one, and never beyond their own access.
   */
  @Post("preview")
  async preview(
    @Context() ctx: RequestContext,
    @AuthUserWithPermission(editAction) user: User,
    @JSONBody() body: unknown,
  ): Promise<RolePreviewResult> {
    const { permissions, path } = validateFields(body, rolePreviewSchema);
    return previewRole(ctx, user, permissions, path);
  }

  @Post("create")
  async create(
    @Context() ctx: RequestContext,
    @AuthUserWithPermission(addAction) user: User,
    @JSONBody() body: unknown,
  ): Promise<CreatedRole> {
    const input = validateFields(body, roleEditorSchema);
    return { id: await createRole(await resolveActor(ctx, user), input) };
  }

  @Put(":id")
  async update(
    @Context() ctx: RequestContext,
    @AuthUserWithPermission(editAction) user: User,
    @Parameter("id", "param") roleId: string,
    @JSONBody() body: unknown,
  ): Promise<void> {
    const input = validateFields(body, roleEditorSchema);
    const actor = await resolveActor(ctx, user);
    const { name, permissionsChanged } = await updateRole(actor, roleId, input);
    if (permissionsChanged) {
      await announcePermissionsChange(
        actor.tenantId,
        { id: roleId, name },
        user,
      );
    }
  }

  @Post(":id/duplicate")
  async duplicate(
    @Context() ctx: RequestContext,
    @AuthUserWithPermission(addAction) user: User,
    @Parameter("id", "param") roleId: string,
    @JSONBody() body: unknown,
  ): Promise<CreatedRole> {
    const { name } = validateFields(body, roleDuplicateSchema);
    const actor = await resolveActor(ctx, user);
    return { id: await duplicateRole(actor, roleId, name) };
  }

  /** The delete dialog of a role: who still holds it, and where they go. */
  @Get(":id/delete-confirm")
  async deleteConfirm(
    @Context() ctx: RequestContext,
    @AuthUserWithPermission(deleteAction) _user: User,
    @Parameter("id", "param") roleId: string,
  ): Promise<ConfirmDialogSerialized> {
    return loadRoleDeleteConfirm(getRequestTenantId(ctx), roleId);
  }
}
