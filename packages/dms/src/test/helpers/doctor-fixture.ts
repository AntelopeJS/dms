import {
  Controller,
  type ControllerClass,
  Get,
  Post,
  UnregisterRoute,
  getRegisteredRoutes,
} from "@antelopejs/interface-api";
import { GetMetadata } from "@antelopejs/interface-core";
import {
  DataController,
  DefaultRoutes,
  RegisterDataController,
} from "@antelopejs/interface-data-api";
import {
  Access,
  AccessMode,
  Listable,
  ModelReference,
} from "@antelopejs/interface-data-api/metadata";
import {
  BasicDataModel,
  Field,
  Model,
  RegisterTable,
  Table,
} from "@antelopejs/interface-database-decorators";
import { AuthUser } from "@antelopejs/interface-dms/auth";
import type { User } from "@antelopejs/interface-dms/auth/db";
import { KpiCard } from "@antelopejs/interface-dms/base";
import { DefaultDataTypes } from "@antelopejs/interface-dms/base/data-types/default-types";
import {
  Column,
  Exported,
  Select,
  TableView,
  TableViewRoutes,
} from "@antelopejs/interface-dms/base/table-view";
import type { Action, Component } from "@antelopejs/interface-dms/component";
import {
  CORE_SCHEMA_NAME,
  DEFAULT_TENANT_ID,
  TENANT_SCHEMA_NAME,
} from "@antelopejs/interface-dms/constants";
import { AuthUserWithPermission } from "@antelopejs/interface-dms/guards";
import {
  PageMetadata,
  RegisterPage,
  RootPageController,
  internal as pageInterfaceInternal,
} from "@antelopejs/interface-dms/page";
import { TenantScopedModel } from "@antelopejs/interface-dms/tenant-scoped-model";

const API = "/api/doctor-fixture";
const CORE_TABLE = "doctor_fixture_core_records";
const TENANT_TABLE = "doctor_fixture_tenant_records";

/** A table in the core schema, which every tenant shares. */
@RegisterTable(CORE_TABLE, CORE_SCHEMA_NAME)
class FixtureCoreRecord extends Table {
  @Field("string") declare _id: string;
  @Field("string") declare name: string;
}

class FixtureCoreRecordModel extends BasicDataModel(
  FixtureCoreRecord,
  CORE_TABLE,
) {}

/** A table in the tenant schema, one instance per tenant. */
@RegisterTable(TENANT_TABLE, TENANT_SCHEMA_NAME)
class FixtureTenantRecord extends Table {
  @Field("string") declare _id: string;
  @Field("string") declare name: string;
  @Field("string") declare secret: string;
}

class FixtureTenantRecordModel extends BasicDataModel(
  FixtureTenantRecord,
  TENANT_TABLE,
) {}

/** The classes a plant function declared, which register themselves as they are declared. */
interface Planted {
  controllers: ControllerClass[];
  pages: ControllerClass[];
}

/** The full ids of the pages the fixture registers. */
export interface DoctorFixturePages {
  orders: string;
  dashboard: string;
  openSelect: string;
  gatedSelect: string;
  exported: string;
  exportedShown: string;
}

export interface PlantedDoctorFixture {
  pages: DoctorFixturePages;
  /** Unregisters the fixture's pages and routes. */
  cleanup(): void;
}

function actionOf(component: Component, id: string): Action {
  const action = component.getAction(id);
  if (!action) throw new Error(`The fixture component has no ${id} action`);
  return action;
}

/** A route no guard protects, a block that calls it, and an action whose gate its route does not check. */
function plantRoutes(): Planted {
  class FixtureOpenController extends Controller(`${API}/open`) {
    /** Planted: no guard, and a block of the dashboard calls it. */
    @Get("ping")
    ping() {
      return "pong";
    }

    /** Twin: guarded, and a block of the dashboard calls it. */
    @Get("secured")
    secured(@AuthUser() _user: User) {
      return "secured";
    }
  }

  @RegisterDataController()
  class FixtureOrdersAPI extends DataController(
    FixtureTenantRecord,
    { list: TableViewRoutes.List, get: TableViewRoutes.Get },
    Controller(`${API}/orders`),
  ) {
    @ModelReference()
    @TenantScopedModel(FixtureTenantRecordModel)
    declare model: FixtureTenantRecordModel;

    @Listable()
    @Access(AccessMode.ReadOnly)
    declare _id: string;

    @Listable()
    @Column({ name: "Name", type: new DefaultDataTypes.StringType() })
    @Access(AccessMode.ReadWrite)
    declare name: string;
  }

  const ordersTable = TableView(FixtureOrdersAPI, {
    realtime: false,
    rowActions: {
      custom: ["refund", "cancel"].map((id) => ({
        id,
        label: id,
        permission: "list",
        target: {
          type: "api" as const,
          url: `${API}/order-actions/${id}`,
          method: "POST" as const,
          successMessage: id,
        },
      })),
    },
  });

  class FixtureOrderActionsController extends Controller(
    `${API}/order-actions`,
  ) {
    /** Planted: the row action is gated by `list`, the route checks only that a member is signed in. */
    @Post("refund")
    refund(@AuthUser() _user: User) {
      return "refunded";
    }

    /** Twin: the route checks the permission the row action is gated by. */
    @Post("cancel")
    cancel(@AuthUserWithPermission(actionOf(ordersTable, "list")) _user: User) {
      return "cancelled";
    }
  }

  @RegisterPage()
  class FixtureOrdersPage extends RootPageController("doctor-fixture-orders", {
    displayName: "Orders",
  }) {
    static orders = ordersTable;
  }

  @RegisterPage()
  class FixtureDashboardPage extends RootPageController(
    "doctor-fixture-dashboard",
    { displayName: "Dashboard" },
  ) {
    static open = KpiCard({ title: "Open", fetchUrl: `${API}/open/ping` });
    static secured = KpiCard({
      title: "Secured",
      fetchUrl: `${API}/open/secured`,
    });
  }

  return {
    controllers: [
      FixtureOpenController,
      FixtureOrdersAPI,
      FixtureOrderActionsController,
    ],
    pages: [FixtureOrdersPage, FixtureDashboardPage],
  };
}

/** A data controller that mounts DefaultRoutes, and models read the same for every tenant. */
function plantDataControllers(): Planted {
  @RegisterDataController()
  class FixtureDefaultAPI extends DataController(
    FixtureTenantRecord,
    { get: DefaultRoutes.Get },
    Controller(`${API}/default`),
  ) {
    @ModelReference()
    @TenantScopedModel(FixtureTenantRecordModel)
    declare model: FixtureTenantRecordModel;

    @Listable()
    @Access(AccessMode.ReadOnly)
    declare name: string;
  }

  @RegisterDataController()
  class FixtureFixedModelAPI extends DataController(
    FixtureCoreRecord,
    { list: TableViewRoutes.List },
    Controller(`${API}/fixed-model`),
  ) {
    /** Planted: one model for every tenant, whatever the request. */
    @ModelReference()
    @Model(FixtureCoreRecordModel)
    declare model: FixtureCoreRecordModel;
  }

  @RegisterDataController()
  class FixtureCallbackModelAPI extends DataController(
    FixtureTenantRecord,
    { list: TableViewRoutes.List },
    Controller(`${API}/callback-model`),
  ) {
    /** Twin: the model is picked from the request. */
    @ModelReference()
    @Model(FixtureTenantRecordModel, () => DEFAULT_TENANT_ID)
    declare model: FixtureTenantRecordModel;
  }

  return {
    controllers: [
      FixtureDefaultAPI,
      FixtureFixedModelAPI,
      FixtureCallbackModelAPI,
    ],
    pages: [],
  };
}

/** A `@Select` field answered to every member, beside one whose page needs a role. */
function plantSelectFields(): Planted {
  @RegisterDataController()
  class FixtureOpenSelectAPI extends DataController(
    FixtureTenantRecord,
    { list: TableViewRoutes.List, select: TableViewRoutes.Select },
    Controller(`${API}/open-select`),
  ) {
    @ModelReference()
    @TenantScopedModel(FixtureTenantRecordModel)
    declare model: FixtureTenantRecordModel;

    /** Planted: its page opens to every member. */
    @Listable()
    @Select()
    @Column({ name: "Name", type: new DefaultDataTypes.StringType() })
    @Access(AccessMode.ReadWrite)
    declare name: string;
  }

  @RegisterDataController()
  class FixtureGatedSelectAPI extends DataController(
    FixtureTenantRecord,
    { list: TableViewRoutes.List, select: TableViewRoutes.Select },
    Controller(`${API}/gated-select`),
  ) {
    @ModelReference()
    @TenantScopedModel(FixtureTenantRecordModel)
    declare model: FixtureTenantRecordModel;

    /** Twin: its page needs a granted role. */
    @Listable()
    @Select()
    @Column({ name: "Name", type: new DefaultDataTypes.StringType() })
    @Access(AccessMode.ReadWrite)
    declare name: string;
  }

  @RegisterPage()
  class FixtureOpenSelectPage extends RootPageController(
    "doctor-fixture-open-select",
    { displayName: "Open select", memberAccess: true },
  ) {
    static table = TableView(FixtureOpenSelectAPI, { realtime: false });
  }

  @RegisterPage()
  class FixtureGatedSelectPage extends RootPageController(
    "doctor-fixture-gated-select",
    { displayName: "Gated select" },
  ) {
    static table = TableView(FixtureGatedSelectAPI, { realtime: false });
  }

  return {
    controllers: [FixtureOpenSelectAPI, FixtureGatedSelectAPI],
    pages: [FixtureOpenSelectPage, FixtureGatedSelectPage],
  };
}

/** An `@Exported` field no table view shows, beside one a column shows. */
function plantExportedFields(): Planted {
  @RegisterDataController()
  class FixtureExportAPI extends DataController(
    FixtureTenantRecord,
    TableViewRoutes.All,
    Controller(`${API}/export`),
  ) {
    @ModelReference()
    @TenantScopedModel(FixtureTenantRecordModel)
    declare model: FixtureTenantRecordModel;

    @Listable()
    @Column({ name: "Name", type: new DefaultDataTypes.StringType() })
    @Access(AccessMode.ReadWrite)
    declare name: string;

    /** Planted: exported, and its only column is hidden. */
    @Listable()
    @Exported()
    @Column({
      name: "Secret",
      type: new DefaultDataTypes.StringType(),
      isVisible: false,
    })
    @Access(AccessMode.ReadWrite)
    declare secret: string;
  }

  @RegisterDataController()
  class FixtureExportShownAPI extends DataController(
    FixtureTenantRecord,
    TableViewRoutes.All,
    Controller(`${API}/export-shown`),
  ) {
    @ModelReference()
    @TenantScopedModel(FixtureTenantRecordModel)
    declare model: FixtureTenantRecordModel;

    /** Twin: exported, and shown as a column. */
    @Listable()
    @Exported()
    @Column({ name: "Name", type: new DefaultDataTypes.StringType() })
    @Access(AccessMode.ReadWrite)
    declare name: string;
  }

  @RegisterPage()
  class FixtureExportPage extends RootPageController("doctor-fixture-export", {
    displayName: "Export",
  }) {
    static table = TableView(FixtureExportAPI, { realtime: false });
  }

  @RegisterPage()
  class FixtureExportShownPage extends RootPageController(
    "doctor-fixture-export-shown",
    { displayName: "Export shown" },
  ) {
    static table = TableView(FixtureExportShownAPI, { realtime: false });
  }

  return {
    controllers: [FixtureExportAPI, FixtureExportShownAPI],
    pages: [FixtureExportPage, FixtureExportShownPage],
  };
}

function fullIdOf(page: ControllerClass): string {
  const fullId = GetMetadata(page, PageMetadata).pageInfo?.fullId;
  if (fullId === undefined) throw new Error(`${page.name} registered no page`);
  return fullId;
}

/**
 * Registers a project's worth of mistakes, one per doctor check, each beside a
 * correct twin the check must not flag. A function, so a suite plants it in its
 * `before` and removes it in its `after`: the registries are shared by every
 * suite of the run.
 */
export async function plantDoctorFixture(): Promise<PlantedDoctorFixture> {
  const routes = plantRoutes();
  plantDataControllers();
  const select = plantSelectFields();
  const exported = plantExportedFields();
  await new Promise<void>((resolve) => setImmediate(resolve));
  const [orders, dashboard] = routes.pages;
  const [openSelect, gatedSelect] = select.pages;
  const [exportedPage, exportedShown] = exported.pages;
  const registered = [
    ...routes.pages,
    ...select.pages,
    ...exported.pages,
  ].flatMap((page) => GetMetadata(page, PageMetadata).pageInfo ?? []);
  return {
    pages: {
      orders: fullIdOf(orders),
      dashboard: fullIdOf(dashboard),
      openSelect: fullIdOf(openSelect),
      gatedSelect: fullIdOf(gatedSelect),
      exported: fullIdOf(exportedPage),
      exportedShown: fullIdOf(exportedShown),
    },
    cleanup() {
      for (const info of registered) {
        pageInterfaceInternal.RegisterPage.unregister(info);
      }
      for (const route of getRegisteredRoutes()) {
        if (route.location.startsWith(API)) UnregisterRoute(Number(route.id));
      }
    },
  };
}
