import {
  Context,
  Controller,
  Get,
  type RequestContext,
} from "@antelopejs/interface-api";
import {
  DataController,
  RegisterDataController,
} from "@antelopejs/interface-data-api";
import {
  Access,
  AccessMode,
  Joined,
  Listable,
  ModelReference,
  Sortable,
} from "@antelopejs/interface-data-api/metadata";
import {
  BasicDataModel,
  Field,
  Model,
  RegisterTable,
  Table,
} from "@antelopejs/interface-database-decorators";
import { Searchable } from "@antelopejs/interface-dms/base";
import { DefaultDataTypes } from "@antelopejs/interface-dms/base/data-types/default-types";
import {
  ArchiveField,
  Column,
  Select,
  TableView,
  TableViewRoutes,
} from "@antelopejs/interface-dms/base/table-view";
import {
  CORE_SCHEMA_NAME,
  TENANT_SCHEMA_NAME,
} from "@antelopejs/interface-dms/constants";
import {
  RegisterPage,
  RootPageController,
} from "@antelopejs/interface-dms/page";
import { TenantScopedModel } from "@antelopejs/interface-dms/tenant-scoped-model";
import "./receipts";

const TABLE = "data_tools_test_sales";

@RegisterTable(TABLE, TENANT_SCHEMA_NAME)
export class Sale extends Table {
  @Field("string") declare _id: string;
  @Field("string") declare label: string;
  @Field("number") declare amount: number;
  @Field("number") declare costPrice: number;
}

export class SaleModel extends BasicDataModel(Sale, TABLE) {}

/** A tenant's sales, served to a table view through its list route. */
@RegisterDataController()
export class SalesDataAPI extends DataController(
  Sale,
  TableViewRoutes.All,
  Controller("/api/data-tools-test/sales"),
) {
  @ModelReference()
  @TenantScopedModel(SaleModel)
  declare model: SaleModel;

  @Listable()
  @Access(AccessMode.ReadOnly)
  declare _id: string;

  @Listable()
  @Column({ name: "Label", type: new DefaultDataTypes.StringType() })
  @Access(AccessMode.ReadWrite)
  declare label: string;

  @Listable()
  @Column({ name: "Amount", type: new DefaultDataTypes.NumberType() })
  @Access(AccessMode.ReadWrite)
  declare amount: number;

  @Listable()
  @Access(AccessMode.ReadWrite)
  declare costPrice: number;
}

/** The page the data tools read: one table view over the sales. */
@RegisterPage()
export class SalesPage extends RootPageController("data-tools-test-sales", {
  displayName: "Sales",
}) {
  static content = TableView(SalesDataAPI, { realtime: false });
}

const LEDGER_TABLE = "data_tools_test_ledger";

@RegisterTable(LEDGER_TABLE, TENANT_SCHEMA_NAME)
export class LedgerEntry extends Table {
  @Field("string") declare _id: string;
  @Field("string") declare label: string;
  @Field("boolean") declare isArchived?: boolean;
}

export class LedgerModel extends BasicDataModel(LedgerEntry, LEDGER_TABLE) {}

/** A tenant's ledger, whose entries are archived rather than deleted, searched on their label. */
@RegisterDataController()
export class LedgerDataAPI extends DataController(
  LedgerEntry,
  TableViewRoutes.All,
  Controller("/api/data-tools-test/ledger"),
) {
  @ModelReference()
  @TenantScopedModel(LedgerModel)
  declare model: LedgerModel;

  @Listable()
  @Access(AccessMode.ReadOnly)
  declare _id: string;

  @Listable()
  @Searchable()
  @Column({
    name: "Label",
    type: new DefaultDataTypes.StringType(),
    filterable: true,
  })
  @Access(AccessMode.ReadWrite)
  declare label: string;

  @ArchiveField()
  @Access(AccessMode.ReadOnly)
  declare isArchived: boolean;
}

/** A table view in archive mode: archived entries leave its list. */
@RegisterPage()
export class LedgerPage extends RootPageController("data-tools-test-ledger", {
  displayName: "Ledger",
}) {
  static content = TableView(LedgerDataAPI, {
    realtime: false,
    archiveMode: true,
    rowActions: { archive: true, restore: true },
  });
}

/** A row of the feed route: `note` is a field its table shows no column for. */
interface FeedRow {
  _id: string;
  kind: string;
  amount: number;
  note: string;
}

const FEED_ROWS: FeedRow[] = ["in", "out", "in", "in", "out"].map(
  (kind, index) => ({
    _id: `feed-${index}`,
    kind,
    amount: (index + 1) * 10,
    note: `hidden-${index}`,
  }),
);
const FEED_KIND_FILTER = "filter_kind";
const feedQueries: string[] = [];

/**
 * A module's own route behind a `TableView.fromSource` table: it filters on
 * `kind` (`filter_kind=is:in`) and answers every matching row, never a page.
 * `requests` answers the query string of each list request it was sent.
 */
export class FeedController extends Controller("/api/data-tools-test/feed") {
  @Get("/")
  list(@Context() ctx: RequestContext) {
    const query = ctx.url.searchParams;
    feedQueries.push(query.toString());
    const kind = query.get(FEED_KIND_FILTER)?.replace(/^is:/, "");
    const rows =
      kind === undefined
        ? FEED_ROWS
        : FEED_ROWS.filter((row) => row.kind === kind);
    return { results: rows, total: rows.length };
  }

  @Get("/requests")
  requests() {
    return { queries: feedQueries };
  }
}

/** A table over the feed route: filtered by the route, sorted and paged by the browser. */
@RegisterPage()
export class FeedPage extends RootPageController("data-tools-test-feed", {
  displayName: "Feed",
}) {
  static content = TableView.fromSource({
    fetchUrl: "/api/data-tools-test/feed",
    capabilities: { filter: true },
    columns: {
      kind: {
        name: "Kind",
        type: new DefaultDataTypes.StringType(),
        filterable: true,
        sortable: true,
      },
      amount: { name: "Amount", type: new DefaultDataTypes.NumberType() },
    },
  });
}

const CUSTOMERS_TABLE = "data_tools_test_customers";

@RegisterTable(CUSTOMERS_TABLE, TENANT_SCHEMA_NAME)
export class Customer extends Table {
  @Field("string") declare _id: string;
  @Field("string") declare name: string;
  @Field("string") declare email: string;
  @Field("string") declare city: string;
}

export class CustomerModel extends BasicDataModel(Customer, CUSTOMERS_TABLE) {}

/** A tenant's customers, whose `email` the code keeps from AI in every workspace. */
@RegisterDataController()
export class CustomersDataAPI extends DataController(
  Customer,
  TableViewRoutes.All,
  Controller("/api/data-tools-test/customers"),
) {
  @ModelReference()
  @TenantScopedModel(CustomerModel)
  declare model: CustomerModel;

  @Listable()
  @Access(AccessMode.ReadOnly)
  declare _id: string;

  @Listable()
  @Searchable()
  @Column({ name: "Name", type: new DefaultDataTypes.StringType() })
  @Access(AccessMode.ReadWrite)
  declare name: string;

  @Listable()
  @Searchable()
  @Sortable()
  @Column({
    name: "Email",
    type: new DefaultDataTypes.StringType(),
    filterable: true,
    ai: false,
  })
  @Access(AccessMode.ReadWrite)
  declare email: string;

  @Listable()
  @Sortable()
  @Column({
    name: "City",
    type: new DefaultDataTypes.StringType(),
    filterable: true,
  })
  @Access(AccessMode.ReadWrite)
  declare city: string;
}

/** The custom action of the customers table, whose rule reads the city. */
export const CUSTOMER_VISIT_ACTION = "visit";

/**
 * A table view with a column its code hides from AI, named by its customers'
 * names, whose rows agents may add and edit.
 */
@RegisterPage()
export class CustomersPage extends RootPageController(
  "data-tools-test-customers",
  { displayName: "Customers" },
) {
  static content = TableView(CustomersDataAPI, {
    realtime: false,
    labelKey: "name",
    rowActions: {
      add: true,
      edit: true,
      custom: [
        {
          id: CUSTOMER_VISIT_ACTION,
          label: "Plan a visit",
          rule: { field: "city", notEquals: "" },
          target: {
            type: "api",
            url: "/api/data-tools-test/customers/visit",
            method: "POST",
            successMessage: "Visit planned",
          },
        },
      ],
    },
  });
}

const VAULT_TABLE = "data_tools_test_vault";

/** A vault entry, whose `code` its model keeps from AI in every table view. */
@RegisterTable(VAULT_TABLE, TENANT_SCHEMA_NAME)
export class VaultEntry extends Table {
  @Field("string") declare _id: string;
  @Field("string") declare label: string;
  @Field("string", { hiddenFromAi: true }) declare code: string;
}

export class VaultModel extends BasicDataModel(VaultEntry, VAULT_TABLE) {}

/** A tenant's vault entries, listed with a `code` column that sets no `ai` option. */
@RegisterDataController()
export class VaultDataAPI extends DataController(
  VaultEntry,
  TableViewRoutes.All,
  Controller("/api/data-tools-test/vault"),
) {
  @ModelReference()
  @TenantScopedModel(VaultModel)
  declare model: VaultModel;

  @Listable()
  @Access(AccessMode.ReadOnly)
  declare _id: string;

  @Listable()
  @Column({ name: "Label", type: new DefaultDataTypes.StringType() })
  @Access(AccessMode.ReadWrite)
  declare label: string;

  @Listable()
  @Sortable()
  @Column({
    name: "Code",
    type: new DefaultDataTypes.StringType(),
    filterable: true,
  })
  @Access(AccessMode.ReadWrite)
  declare code: string;
}

/** The first table view over the vault entries, whose rows agents may add and edit. */
@RegisterPage()
export class VaultPage extends RootPageController("data-tools-test-vault", {
  displayName: "Vault",
}) {
  static content = TableView(VaultDataAPI, {
    realtime: false,
    labelKey: "label",
    rowActions: { add: true, edit: true },
  });
}

/** A second data controller over the vault entries, with its own columns and no `ai` option. */
@RegisterDataController()
export class StrongboxDataAPI extends DataController(
  VaultEntry,
  TableViewRoutes.All,
  Controller("/api/data-tools-test/strongbox"),
) {
  @ModelReference()
  @TenantScopedModel(VaultModel)
  declare model: VaultModel;

  @Listable()
  @Access(AccessMode.ReadOnly)
  declare _id: string;

  @Listable()
  @Column({ name: "Entry", type: new DefaultDataTypes.StringType() })
  @Access(AccessMode.ReadWrite)
  declare label: string;

  @Listable()
  @Sortable()
  @Column({
    name: "Secret code",
    type: new DefaultDataTypes.StringType(),
    filterable: true,
  })
  @Access(AccessMode.ReadWrite)
  declare code: string;
}

/** The second table view over the vault entries, whose rows agents may add and edit. */
@RegisterPage()
export class StrongboxPage extends RootPageController(
  "data-tools-test-strongbox",
  { displayName: "Strongbox" },
) {
  static content = TableView(StrongboxDataAPI, {
    realtime: false,
    labelKey: "label",
    rowActions: { add: true, edit: true },
  });
}

const DOSSIERS_TABLE = "data_tools_test_dossiers";

@RegisterTable(DOSSIERS_TABLE, TENANT_SCHEMA_NAME)
export class Dossier extends Table {
  @Field("string") declare _id: string;
  @Field("string") declare title: string;
  @Field("string") declare vaultId: string;
}

export class DossierModel extends BasicDataModel(Dossier, DOSSIERS_TABLE) {}

/** A tenant's dossiers, whose `vaultCode` column joins the hidden `code` of a vault entry. */
@RegisterDataController()
export class DossiersDataAPI extends DataController(
  Dossier,
  TableViewRoutes.All,
  Controller("/api/data-tools-test/dossiers"),
) {
  @ModelReference()
  @TenantScopedModel(DossierModel)
  declare model: DossierModel;

  @Listable()
  @Access(AccessMode.ReadOnly)
  declare _id: string;

  @Listable()
  @Column({ name: "Title", type: new DefaultDataTypes.StringType() })
  @Access(AccessMode.ReadWrite)
  declare title: string;

  @Listable()
  @Access(AccessMode.ReadWrite)
  declare vaultId: string;

  @Listable()
  @Column({ name: "Vault code", type: new DefaultDataTypes.StringType() })
  @Joined({ table: VaultEntry, localKey: "vaultId", remoteField: "code" })
  declare vaultCode: string;
}

/** A table view whose column joins a field its model keeps from AI. */
@RegisterPage()
export class DossiersPage extends RootPageController(
  "data-tools-test-dossiers",
  { displayName: "Dossiers" },
) {
  static content = TableView(DossiersDataAPI, { realtime: false });
}

const REGISTRY_VAULT_TABLE = "data_tools_test_registry_vault";

/** A vault entry of the core schema, whose `code` its model keeps from AI. */
@RegisterTable(REGISTRY_VAULT_TABLE, CORE_SCHEMA_NAME)
export class RegistryVaultEntry extends Table {
  @Field("string") declare _id: string;
  @Field("string") declare label: string;
  @Field("string", { hiddenFromAi: true }) declare code: string;
}

export class RegistryVaultModel extends BasicDataModel(
  RegistryVaultEntry,
  REGISTRY_VAULT_TABLE,
) {}

const REGISTRY_DOSSIERS_TABLE = "data_tools_test_registry_dossiers";

/** A dossier of the core schema, which points at a registry vault entry. */
@RegisterTable(REGISTRY_DOSSIERS_TABLE, CORE_SCHEMA_NAME)
export class RegistryDossier extends Table {
  @Field("string") declare _id: string;
  @Field("string") declare title: string;
  @Field("string") declare vaultId: string;
}

export class RegistryDossierModel extends BasicDataModel(
  RegistryDossier,
  REGISTRY_DOSSIERS_TABLE,
) {}

/** The registry dossiers a relation picks from, each selected with its `vaultCode`, which joins the hidden `code` of a registry vault entry. */
@RegisterDataController()
export class RegistryDossierChoicesDataAPI extends DataController(
  RegistryDossier,
  TableViewRoutes.All,
  Controller("/api/data-tools-test/registry-dossiers"),
) {
  @ModelReference()
  @Model(RegistryDossierModel)
  declare model: RegistryDossierModel;

  @Select()
  @Access(AccessMode.ReadOnly)
  declare _id: string;

  @Select()
  @Access(AccessMode.ReadOnly)
  declare title: string;

  @Select()
  @Joined({
    table: RegistryVaultEntry,
    localKey: "vaultId",
    remoteField: "code",
  })
  declare vaultCode: string;
}

const FILINGS_TABLE = "data_tools_test_filings";

/** A filing of the core schema, which relates to a registry dossier. */
@RegisterTable(FILINGS_TABLE, CORE_SCHEMA_NAME)
export class Filing extends Table {
  @Field("string") declare _id: string;
  @Field("string") declare title: string;
  @Field("string") declare dossierId: string;
}

export class FilingModel extends BasicDataModel(Filing, FILINGS_TABLE) {}

/** The filings, whose `dossierId` relation resolves each dossier as {@link RegistryDossierChoicesDataAPI} selects it. */
@RegisterDataController()
export class FilingsDataAPI extends DataController(
  Filing,
  TableViewRoutes.All,
  Controller("/api/data-tools-test/filings"),
) {
  @ModelReference()
  @Model(FilingModel)
  declare model: FilingModel;

  @Listable()
  @Access(AccessMode.ReadOnly)
  declare _id: string;

  @Listable()
  @Column({ name: "Title", type: new DefaultDataTypes.StringType() })
  @Access(AccessMode.ReadWrite)
  declare title: string;

  @Listable()
  @Column({
    name: "Dossier",
    type: new DefaultDataTypes.RelationType({
      dataApiController: RegistryDossierChoicesDataAPI,
      keyMapping: { label: "vaultCode", value: "_id" },
    }),
  })
  @Access(AccessMode.ReadWrite)
  declare dossierId: string;
}

/** A table view whose relation column is labelled by a field that joins one its model keeps from AI. */
@RegisterPage()
export class FilingsPage extends RootPageController("data-tools-test-filings", {
  displayName: "Filings",
}) {
  static content = TableView(FilingsDataAPI, { realtime: false });
}
