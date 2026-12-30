import { expect } from "chai";
import fs from "node:fs";
import path from "node:path";
import type {
  MapResourcesInput,
  MappedResource,
  OpResult,
  TableViewSettings,
} from "@antelopejs/interface-dms-builder";
import {
  ConfigureBlock,
  ConfigureTableView,
  GetResourceStructure,
  ListPages,
  ListResources,
  MapResources,
} from "../../../../implementations/dms-builder";
import {
  getWritableProject,
  invalidateResourceIndex,
  invalidateSourceIndex,
} from "../../../../implementations/dms-builder/engine";
import {
  createFixture,
  expectOk,
  type Fixture,
  snapshotFixture,
} from "../harness";
import { MODULE, OP_TIMEOUT } from "../mapped-database";
import { fileText } from "./file-text";
import { connectCatalog, removeCatalog } from "./mapped-catalog";
import { Column, Relation, STATUS } from "./shop-orders";
import { defined } from "../../../helpers/defined";

let current: Fixture | undefined;

/** A fresh app for the engine to rewrite; the one the helpers below read. */
export function freshApp(): Fixture {
  current = createFixture({ modules: [MODULE] });
  return current;
}

let mapped = false;

/**
 * A fresh app with the shop mapped by {@link ordersInput}. The first call maps
 * it and snapshots the result; later calls copy that snapshot back, until
 * {@link removeShopCatalog}.
 */
export async function freshMappedApp(): Promise<Fixture> {
  if (mapped) {
    current = createFixture({ fromSnapshot: true });
    return current;
  }
  const fixture = freshApp();
  expectOk(await MapResources(ordersInput()), "MapResources");
  snapshotFixture();
  mapped = true;
  return fixture;
}

function app(): Fixture {
  if (!current) {
    throw new Error("freshApp() was not called");
  }
  return current;
}

const DESCRIPTIONS = [
  Relation("customers", [
    Column("id", "string", { nullable: false }),
    Column("name", "string"),
  ]),
  Relation("orders", [
    Column("id", "string", { nullable: false }),
    Column("reference", "string"),
    Column("status", "string"),
    Column("channel", "string"),
    Column("total", "number"),
    Column("created_at", "date"),
  ]),
];
/** The shop connection the specs map, answering from the descriptions above. */
export function installShopCatalog(): void {
  connectCatalog(DESCRIPTIONS);
}

export function removeShopCatalog(): void {
  removeCatalog();
  mapped = false;
}

/** Registers the shop catalog, per-test app hook and teardown for a suite. */
export function useShopCatalog(
  suite: Mocha.Suite,
  setup: () => Fixture | Promise<Fixture> = freshApp,
): void {
  suite.timeout(OP_TIMEOUT);
  before(installShopCatalog);
  beforeEach(async () => {
    await setup();
  });
  after(removeShopCatalog);
}

export function ordersInput(
  extra: Partial<MappedResource> = {},
): MapResourcesInput {
  return {
    module: MODULE,
    connection: "shop",
    resources: [
      {
        relation: "shop.customers",
        tableView: true,
        writable: false,
        fields: [{ column: "name" }],
      },
      {
        relation: "shop.orders",
        label: "reference",
        tableView: true,
        writable: false,
        fields: [
          { column: "reference" },
          { column: "status", filterable: true, display: STATUS },
          { column: "channel", filterable: true },
          { column: "total", display: { kind: "price" } },
          { column: "created_at", sortable: true },
        ],
        ...extra,
      },
    ],
  };
}

export function ordersPage() {
  return ListPages().then((pages) => {
    const page = pages.find((entry) => entry.id === "shop-orders");
    expect(page, "the orders page").to.not.equal(undefined);
    return defined(page);
  });
}

/** Where the orders controller is written. */
export function ordersControllerPath(): string {
  return path.join(
    app().root,
    "modules",
    MODULE,
    "src",
    "shop/orders/data-api.ts",
  );
}

/**
 * Rewrites the orders controller's text while the engine holds the project in
 * memory, as a developer editing a file under a running builder does, then lets
 * the engine read the file again.
 */
export function editOrdersController(edit: (text: string) => string): void {
  getWritableProject();
  const file = ordersControllerPath();
  fs.writeFileSync(file, edit(fs.readFileSync(file, "utf8")));
  invalidateSourceIndex();
  invalidateResourceIndex();
}

/** Rewrites the orders page's text under a running builder, as {@link editOrdersController} does the controller's. */
export async function editOrdersPage(
  edit: (text: string) => string,
): Promise<void> {
  getWritableProject();
  const file = (await ordersPage()).filepath;
  const before = fs.readFileSync(file, "utf8");
  const after = edit(before);
  expect(after, "the page edit applies").to.not.equal(before);
  fs.writeFileSync(file, after);
  invalidateSourceIndex();
}

/** The orders controller's text. */
export function ordersControllerText(): string {
  return fs.readFileSync(ordersControllerPath(), "utf8");
}

export async function pageSource(): Promise<string> {
  return fileText((await ordersPage()).filepath).replace(/\s+/g, " ");
}

/** The error a refused operation answered, as text. */
export function refusal(result: OpResult<unknown>): string {
  expect(result.ok, "the settings are refused").to.equal(false);
  return JSON.stringify(result.ok ? "" : result.error);
}

/** Sets the options on the orders page and expects them written. */
export async function configure(settings: TableViewSettings) {
  const page = await ordersPage();
  const result = await ConfigureTableView(page.ref, settings);
  expectOk(result, "ConfigureTableView");
  return result.ok ? result : { changes: [], warnings: undefined };
}

/** Patches the orders TableView block and asserts the write succeeded. */
export async function setOnTable(
  patch: Parameters<typeof ConfigureBlock>[1],
): Promise<void> {
  expectOk(
    await ConfigureBlock(`${(await ordersPage()).ref}#table`, patch),
    "ConfigureBlock",
  );
}

/** The ref of the mapped orders resource. */
export async function ordersRef(): Promise<string> {
  const orders = (await ListResources()).find(
    (resource) => resource.tableName === "orders",
  );
  expect(orders, "the orders resource").to.not.equal(undefined);
  return defined(orders).ref;
}

/** Whether the orders controller lets the TableView filter or sort on a column. */
export async function ordersFlag(
  column: string,
  flag: "filterable" | "sortable",
): Promise<boolean | undefined> {
  const structure = expectOk(
    await GetResourceStructure(await ordersRef()),
    "GetResourceStructure",
  );
  return structure.fields.find((field) => field.name === column)?.[flag];
}
