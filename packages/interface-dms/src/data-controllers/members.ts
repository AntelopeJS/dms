import { Controller, type RequestContext } from "@antelopejs/interface-api";
import {
  DataController,
  type DataControllerCallback,
  type DataControllerInstance,
  GetDataControllerMeta,
} from "@antelopejs/interface-data-api";
import { Validation } from "@antelopejs/interface-data-api/components";
import {
  Access,
  AccessMode,
  Joined,
  Listable,
  ModelReference,
  Sortable,
} from "@antelopejs/interface-data-api/metadata";
import { TenantMember, TenantMemberModel } from "../db";
import { TenantScopedModel } from "../tenant-scoped-model";
import { User } from "../auth/db";
import { DefaultDataTypes } from "../base/data-types/default-types";
import { Searchable } from "../base/searchable";
import {
  Column,
  DefaultDisplays,
  Exported,
  Select,
  TableViewRoutes,
} from "../base/table-view";
import { ReadonlyBehaviorType } from "../base/types";
import { getRequestTenantId } from "../request-tenant";
import { GetModel } from "@antelopejs/interface-database-decorators";
import type { MemberChange } from "../hooks";
import { changeTenantMembers } from "../tenant-members";
import { authorizeAction } from "../base/table-view/internal/auth";
import {
  describeMemberEdit,
  describeMemberRemoval,
  type MemberEdit,
} from "../internal/member-changes";
import { editMembershipInTurn } from "../internal/tenant-ownership";
import { roleSettingDataAPI } from "./roles";

const ROLE_KEY_MAPPING = { label: "name", value: "_id" } as const;

/** "Active now" lasts this long after the member's last request. */
const ACTIVE_NOW_MS = 5 * 60 * 1000;

const SYSTEM_MANAGED_FIELD = {
  edit: ReadonlyBehaviorType.hidden,
  view: ReadonlyBehaviorType.disabled,
  new: ReadonlyBehaviorType.hidden,
};

/** What a table edit or delete changes, read from its request and the rows. */
type MemberRouteChanges<A extends unknown[]> = (
  controller: DataControllerInstance,
  model: TenantMemberModel,
  args: A,
) => Promise<MemberChange[]>;

async function describeEditRoute(
  controller: DataControllerInstance,
  model: TenantMemberModel,
  [, params, body]: Parameters<typeof TableViewRoutes.Edit.func>,
): Promise<MemberChange[]> {
  const member = await model.get(String(params.id));
  if (!member) return [];
  const edit: MemberEdit = await Validation.ValidateTypes(
    GetDataControllerMeta(controller),
    Validation.ParseBody(body),
  );
  return describeMemberEdit(member, edit);
}

async function describeDeleteRoute(
  _controller: DataControllerInstance,
  model: TenantMemberModel,
  [, params]: Parameters<typeof TableViewRoutes.Delete.func>,
): Promise<MemberChange[]> {
  const ids = [params.id].flat().map(String);
  const members = await Promise.all(ids.map((id) => model.get(id)));
  return members
    .filter((member): member is TenantMember => member !== undefined)
    .map(describeMemberRemoval);
}

/**
 * `route` inside `changeTenantMembers`. The caller's permission comes first: a
 * change is described, announced and admitted for those who may make it.
 */
function memberWriteRoute<
  O,
  R,
  A extends [RequestContext, unknown, unknown, User, ...unknown[]],
>(
  actionId: string,
  route: DataControllerCallback<O, R, A>,
  describe: MemberRouteChanges<A>,
): DataControllerCallback<O, R, A> {
  return {
    ...route,
    async func(...args: A) {
      const [ctx, , , user] = args;
      const tenantId = getRequestTenantId(ctx);
      await authorizeAction(this, actionId, user, tenantId);
      return changeTenantMembers(tenantId, async () => ({
        changes: await describe(
          this,
          GetModel(TenantMemberModel, tenantId),
          args,
        ),
        write: async () => route.func.apply(this, args),
      }));
    },
  };
}

/** The edit route writes back the whole row it read, so another edit must not land in between. */
const oneEditAtATime: typeof TableViewRoutes.Edit = {
  ...TableViewRoutes.Edit,
  func(...args) {
    const [ctx, params] = args;
    return editMembershipInTurn(
      getRequestTenantId(ctx),
      String(params.id),
      async () => TableViewRoutes.Edit.func.apply(this, args),
    );
  },
};

const {
  new: _unmountedNew,
  import: _unmountedImport,
  archive: _unmountedArchive,
  restore: _unmountedRestore,
  ...memberTableRoutes
} = TableViewRoutes.All;

/**
 * The members of the request's tenant, on `/api/tables/members`. The DMS
 * registers it, so a module only refers to it, as the `dataApiController` of a
 * `RelationType` for instance.
 *
 * It has every default table view route but `new`, `import`, `archive` and
 * `restore`. Its edit and delete go through `changeTenantMembers`. `name`, `email`, `avatar`,
 * `isValidated`, `lastActiveAt` and `twoFactorMethods` are read from `User`.
 */
export class memberSettingDataAPI extends DataController(
  TenantMember,
  {
    ...memberTableRoutes,
    edit: memberWriteRoute("edit", oneEditAtATime, describeEditRoute),
    delete: memberWriteRoute(
      "delete",
      TableViewRoutes.Delete,
      describeDeleteRoute,
    ),
  },
  Controller("/api/tables/members"),
) {
  @ModelReference()
  @TenantScopedModel(TenantMemberModel)
  declare model: TenantMemberModel;

  @Select()
  @Listable()
  @Exported()
  @Access(AccessMode.ReadOnly)
  declare _id: string;

  @Listable()
  @Access(AccessMode.ReadOnly)
  declare userId: string;

  @Select(["userId"])
  @Listable(["userId"])
  @Searchable()
  @Exported()
  @Column({
    name: "$page.settings.members.column.member",
    type: new DefaultDataTypes.StringType({
      placeholder: "$page.settings.members.placeholder.name",
    }),
    filterable: true,
    size: 260,
    display: new DefaultDisplays.IdentityDisplay({
      avatarField: "avatar",
      subtitleField: "email",
      selfField: "userId",
      selfLabel: "$page.settings.members.you",
      badges: [
        {
          field: "isValidated",
          equals: false,
          label: "$page.settings.members.email_not_verified",
          tone: "warning",
        },
      ],
    }),
  })
  @Sortable({ noIndex: true })
  @Joined({ table: User, localKey: "userId", remoteField: "name" })
  declare name: string;

  /**
   * User avatar, on the `select` endpoint so relation pickers targeting DMS
   * members can render it (see `RelationType.keyMapping.avatar`), and in the
   * list for the members page.
   */
  @Select(["userId"])
  @Listable(["userId"])
  @Joined({ table: User, localKey: "userId", remoteField: "avatar" })
  declare avatar: DefaultDataTypes.ImageValue | null;

  @Select(["userId"])
  @Listable(["userId"])
  @Searchable()
  @Exported()
  @Column({
    name: "$page.settings.members.column.email",
    type: new DefaultDataTypes.EmailType({
      placeholder: "$page.settings.members.placeholder.email",
    }),
    filterable: true,
    isVisible: false,
  })
  @Sortable({ noIndex: true })
  @Joined({ table: User, localKey: "userId", remoteField: "email" })
  declare email: string;

  @Listable()
  @Column({
    name: "$page.settings.members.column.roles",
    type: new DefaultDataTypes.RelationType({
      multiple: true,
      placeholder: "$page.settings.members.placeholder.roles",
      dataApiController: roleSettingDataAPI,
      keyMapping: ROLE_KEY_MAPPING,
    }),
    description: "$page.settings.members.description.roles",
    filterable: true,
    size: 140,
    display: new DefaultDisplays.PillsDisplay({
      exclusive: {
        field: "isTenantOwner",
        label: "$page.settings.members.owner",
        icon: "i-ph-crown",
      },
      emptyLabel: "$page.settings.members.no_role",
    }),
  })
  @Access(AccessMode.ReadWrite)
  declare roleIds: string[];

  @Listable()
  @Exported()
  @Column({
    name: "$page.settings.members.column.tenant_owner",
    type: new DefaultDataTypes.BooleanType(),
    description: "$page.settings.members.description.tenant_owner",
    isVisible: false,
  })
  @Access(AccessMode.ReadWrite)
  declare isTenantOwner: boolean;

  /**
   * Last time the member used the dashboard, from `User.lastActiveAt`. `null`
   * for a member who never signed in.
   */
  @Listable(["userId"])
  @Exported()
  @Column({
    name: "$page.settings.members.column.last_active",
    type: new DefaultDataTypes.DateType(),
    description: "$page.settings.members.description.last_active",
    readonlyBehavior: SYSTEM_MANAGED_FIELD,
    size: 130,
    display: new DefaultDisplays.RelativeDateDisplay({
      nowWithinMs: ACTIVE_NOW_MS,
      nowLabel: "$page.settings.members.active_now",
      emptyLabel: "$page.settings.members.never_signed_in",
      emptyTone: "warning",
    }),
  })
  @Sortable({ noIndex: true })
  @Joined({ table: User, localKey: "userId", remoteField: "lastActiveAt" })
  declare lastActiveAt: Date | null;

  /**
   * Second factors the member enabled (`totp`, `email`); empty when two-factor
   * authentication is off. The secrets themselves never leave the user row.
   */
  @Listable(["userId"])
  @Column({
    name: "$page.settings.members.column.two_factor",
    type: new DefaultDataTypes.SelectType({
      multiple: true,
      items: [
        { value: "totp", label: "$page.settings.members.two_factor.totp" },
        { value: "email", label: "$page.settings.members.two_factor.email" },
      ],
    }),
    readonlyBehavior: SYSTEM_MANAGED_FIELD,
    size: 100,
    display: new DefaultDisplays.IndicatorDisplay({
      onLabel: "$page.settings.members.two_factor_on",
      offLabel: "$page.settings.members.two_factor_off",
      onIcon: "i-ph-shield-check",
      offIcon: "i-ph-shield",
    }),
  })
  @Access(AccessMode.ReadOnly)
  @Joined({ table: User, localKey: "userId", remoteField: "twoFactorMethods" })
  declare twoFactorMethods: string[] | null;

  @Listable()
  @Exported()
  @Column({
    name: "$page.settings.members.column.joined_at",
    type: new DefaultDataTypes.DateType(),
    description: "$page.settings.members.description.joined_at",
    size: 130,
    readonlyBehavior: {
      edit: ReadonlyBehaviorType.disabled,
      view: ReadonlyBehaviorType.disabled,
      new: ReadonlyBehaviorType.hidden,
    },
  })
  @Sortable()
  @Access(AccessMode.ReadOnly)
  declare joinedAt: Date;

  @Listable(["userId"])
  @Exported()
  @Joined({ table: User, localKey: "userId", remoteField: "isValidated" })
  declare isValidated: boolean;
}
