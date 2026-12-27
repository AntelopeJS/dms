import { ImplementInterface } from "@antelopejs/interface-core";
import { expect } from "chai";
import * as permissionsImpl from "../../../../implementations/dms/permissions";
import { DefaultLayout } from "@antelopejs/interface-dms/base/layouts";
import {
  ComponentBuilder,
  type ComponentInfoSerialized,
} from "@antelopejs/interface-dms/component";
import { withPermissionAncestors } from "@antelopejs/interface-dms/internal/permission-ids";
import {
  type ComponentNodeMap,
  filterComponents,
} from "@antelopejs/interface-dms/page/layout-filter";
import { filterLayoutHeaderActions } from "@antelopejs/interface-dms/page/internal/layout-filter";
import * as permissionsInterface from "@antelopejs/interface-dms/permissions";
import { z } from "zod";
import { headerActionsOf } from "../../../helpers/serialized-options";

const CONTEXT = { tenantId: "tenant", user: undefined };

const CATEGORY = "lfw-watches";
const PAGE = `${CATEGORY}.page`;
const HOST = `${PAGE}.host`;
const HELD = `${PAGE}.held`;
const DENIED = `${PAGE}.denied`;

const REGISTERED = [
  { id: CATEGORY, title: "Watches" },
  { id: PAGE, title: "Page" },
  { id: HOST, title: "Host" },
  { id: HELD, title: "Held" },
  { id: DENIED, title: "Denied" },
];

const OPEN = { functionId: "open" };
const GRANTED = { functionId: "granted", requirePermission: HELD };
const WITHHELD = { functionId: "withheld", requirePermission: DENIED };

interface ServedHost {
  drawer: { content: { options: { watchActions: { functionId: string }[] } } };
}

const isServedHost = (value: unknown): value is ServedHost =>
  value instanceof Object &&
  "drawer" in value &&
  value.drawer instanceof Object &&
  "content" in value.drawer &&
  value.drawer.content instanceof Object &&
  "options" in value.drawer.content &&
  value.drawer.content.options instanceof Object &&
  "watchActions" in value.drawer.content.options &&
  Array.isArray(value.drawer.content.options.watchActions);

/** The ids of the watches a host embeds that the caller is served, in order. */
async function servedWatchIds(
  embedded: unknown[],
  permissions: Set<string>,
): Promise<string[]> {
  const host = new ComponentBuilder<{ drawer: { content: unknown } }>(
    "WatchesDrawerHost",
  ).options({ drawer: { content: { options: { watchActions: embedded } } } });
  const hostMap: ComponentNodeMap = new Map([
    [HOST, { component: host, permissionId: HOST, depth: 0, access: "own" }],
  ]);
  const served = await filterComponents(
    { host: await host.serialize() },
    PAGE,
    permissions,
    hostMap,
    CONTEXT,
  );
  const options = served.host?.options;
  if (!isServedHost(options)) {
    throw new Error("The served host carries no embedded watches");
  }
  return options.drawer.content.options.watchActions.map(
    (watch) => watch.functionId,
  );
}

function registerPermissions(): void {
  ImplementInterface(permissionsInterface, permissionsImpl);
  for (const permission of REGISTERED) {
    permissionsInterface.RegisterPermission(permission.id, permission);
  }
}

function unregisterPermissions(): void {
  for (const { id } of REGISTERED) {
    permissionsInterface.UnregisterPermission(id);
  }
}

describe("[unit] interfaces/dms/page — the watches embedded in a component's options", () => {
  before(registerPermissions);
  after(unregisterPermissions);

  it("serves the open watch and the granted one, and withholds the one the caller lacks", async () => {
    expect(
      await servedWatchIds(
        [OPEN, GRANTED, WITHHELD],
        new Set(withPermissionAncestors([HOST, HELD])),
      ),
    ).to.deep.equal(["open", "granted"]);
  });

  it("withholds a watch it cannot read instead of failing the page, whatever the caller holds", async () => {
    expect(
      await servedWatchIds(
        [null, OPEN, { functionId: "odd", requirePermission: 5 }, GRANTED],
        new Set(withPermissionAncestors([HOST, HELD])),
      ),
    ).to.deep.equal(["open", "granted"]);
    expect(
      await servedWatchIds(
        [null, OPEN, { requirePermission: 5 }],
        new Set(["*"]),
      ),
    ).to.deep.equal(["open"]);
  });
});

describe("[unit] interfaces/dms/page — the watches of a block a header button opens", () => {
  const watchedBlock = (nested?: ComponentBuilder<object>) => {
    const block = new ComponentBuilder<object>("WatchedBlock")
      .options({})
      .watch("CHANGE", "open")
      .watch("CHANGE", "granted", { requirePermission: HELD })
      .watch("CHANGE", "withheld", { requirePermission: DENIED });
    return nested ? block.child("nested", nested) : block;
  };
  const watched = DefaultLayout({
    headerActions: [
      {
        id: "edit",
        label: "Edit",
        target: { type: "drawer", component: watchedBlock(watchedBlock()) },
      },
      {
        id: "close",
        label: "Close",
        target: { type: "api", url: "/api/close", successMessage: "Closed" },
        confirm: { title: "Close?", component: watchedBlock() },
      },
    ],
  });
  const WatchedBlock = z.object({
    options: z.object({
      watchActions: z.array(z.object({ functionId: z.string() })),
    }),
  });
  const watchIds = (block: ComponentInfoSerialized | undefined) =>
    WatchedBlock.parse(block).options.watchActions.map(
      ({ functionId }) => functionId,
    );

  async function watchesInDrawerNestedAndConfirm(granted: string[]) {
    const { headerActions } = headerActionsOf(
      await filterLayoutHeaderActions(
        watched,
        async () => new Set(withPermissionAncestors(granted)),
        CONTEXT,
        PAGE,
      ),
    );
    const [edit, close] = headerActions;
    const drawer =
      edit?.target && "component" in edit.target
        ? edit.target.component
        : undefined;
    const confirm =
      close?.confirm && "component" in close.confirm
        ? close.confirm.component
        : undefined;
    return {
      drawer: watchIds(drawer),
      nested: watchIds(drawer?.children?.[0]?.component),
      confirm: watchIds(confirm),
    };
  }

  before(registerPermissions);
  after(unregisterPermissions);

  it("leaves out those whose permission the caller lacks, as in the page (fails when only the page's own components are checked)", async () => {
    const kept = ["open", "granted"];
    expect(await watchesInDrawerNestedAndConfirm([HELD])).to.deep.equal({
      drawer: kept,
      nested: kept,
      confirm: kept,
    });
  });

  it("serves them all to a caller who holds each permission", async () => {
    const all = ["open", "granted", "withheld"];
    expect(await watchesInDrawerNestedAndConfirm([HELD, DENIED])).to.deep.equal(
      {
        drawer: all,
        nested: all,
        confirm: all,
      },
    );
  });
});

describe("[unit] interfaces/dms/page/layout-filter — a component without options", () => {
  it("runs its filter all the same (fails when a filter is skipped until options are set)", async () => {
    const bare = new ComponentBuilder<{ tenantId?: string }>("Bare").onFilter(
      (_permissions, options, _permissionId, { tenantId }) => ({
        ...options,
        tenantId,
      }),
    );
    const served = await filterComponents(
      { host: await bare.serialize() },
      PAGE,
      new Set([HOST]),
      new Map([
        [
          HOST,
          { component: bare, permissionId: HOST, depth: 0, access: "own" },
        ],
      ]),
      CONTEXT,
    );
    expect(served.host?.options).to.deep.equal({ tenantId: "tenant" });
  });
});
