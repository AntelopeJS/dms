import { GetMetadata } from "@antelopejs/interface-core";
import { RunWithModuleContext } from "@antelopejs/interface-core/modules";
import {
  Category,
  internal as pageInternal,
  type ModuleInfo,
  PageController,
  PageMetadata,
  RegisterModule,
  workspaceSettingsCategory,
} from "@antelopejs/interface-dms/page";
import { moduleRootCategories } from "@antelopejs/interface-dms/page/internal/registry";
import { expect } from "chai";
import {
  internal as tenantAccess,
  RegisterTenantAccessGate,
} from "@antelopejs/interface-dms/tenant-access";
import { readRegistrySnapshot } from "../../../implementations/dms/services";
import {
  compileModules,
  type MockupInstalledModule,
  moduleStates,
  NO_MODULES,
  readModulePages,
} from "../../../mockup";
import { moduleContext, runningModule } from "../../helpers/mockup-modules";

/** What the catalog calls the module: the id of its `RegisterModule` root. */
const ID = "mreg-saas";
const PACKAGE = "@antelopejs/dms-mreg-saas";
/** The AntelopeJS module the test runs dms-saas as, and a second one that registers pages of its own. */
const OWNER = "mreg-saas-module";
const OTHER = "mreg-other-module";
const CATALOG = [
  { id: ID, package: PACKAGE, icon: "i-ph-buildings", category: "business" },
];

const GENERAL = "mreg-general";
const BILLING = "mreg-billing";
const EXPORT = "mreg-data-export";
const HIDDEN_SETTING = "mreg-hidden-setting";
const HIDDEN_GROUP = "mreg-hidden-group";

function installedState(
  running: readonly string[],
): MockupInstalledModule | undefined {
  const context = {
    ...moduleContext({ catalog: CATALOG }),
    runtime: running.map((id) => ({
      id,
      packageName: PACKAGE,
      isPackageSource: true,
      status: "active",
      localPath: "/work/module",
    })),
    registry: readRegistrySnapshot(),
  };
  const [state] = moduleStates([ID], context);
  return state?.kind === "catalog" && state.installed ? state : undefined;
}

/** Registers, as the AntelopeJS modules `OWNER` and `OTHER`, what dms-saas registers and what a second module adds; answers how to undo it. */
async function registerFakeModules(): Promise<Array<() => void>> {
  const undo: Array<() => void> = [];
  const gate = { id: ID, order: 0, gate: () => ({ allowed: true as const }) };
  const extension = {
    extensionName: "MreqMembersExtension",
    targetFullId: "settings.workspace.members",
    components: [],
  };
  await RunWithModuleContext({ module: OWNER }, async () => {
    const info: ModuleInfo = {
      id: ID,
      title: "SaaS",
      description: "Workspaces, plans and subscription billing.",
      icon: "i-ph-buildings",
    };
    const root = RegisterModule(info);
    undo.push(() => {
      pageInternal.RegisterModule.unregister(info);
      pageInternal.RegisterCategory.unregister(root);
      moduleRootCategories.delete(ID);
    });
    for (const [id, name] of [
      [GENERAL, "General"],
      [BILLING, "Billing"],
      [EXPORT, "Data export"],
    ]) {
      const page = PageController(id, {
        displayName: name,
        icon: "i-ph-gear",
        category: workspaceSettingsCategory,
      });
      const metadata = GetMetadata(page, PageMetadata);
      await metadata.Register();
      undo.push(() => metadata.Dispose());
    }
    const group = Category("mreg-group", {
      displayName: "Group",
      category: workspaceSettingsCategory,
    });
    undo.push(() => pageInternal.RegisterCategory.unregister(group));
    const hiddenGroup = Category(HIDDEN_GROUP, {
      displayName: "Hidden group",
      category: workspaceSettingsCategory,
      hidden: true,
    });
    undo.push(() => pageInternal.RegisterCategory.unregister(hiddenGroup));
    const hiddenSetting = PageController(HIDDEN_SETTING, {
      displayName: "Hidden setting",
      category: workspaceSettingsCategory,
      hidden: true,
    });
    const hiddenSettingMetadata = GetMetadata(hiddenSetting, PageMetadata);
    await hiddenSettingMetadata.Register();
    undo.push(() => hiddenSettingMetadata.Dispose());
    const hidden = PageController("mreg-hidden", {
      displayName: "Hidden",
      module: ID,
      hidden: true,
    });
    const hiddenMetadata = GetMetadata(hidden, PageMetadata);
    await hiddenMetadata.Register();
    undo.push(() => hiddenMetadata.Dispose());
    pageInternal.RegisterPageExtension.register(extension);
    undo.push(() => pageInternal.RegisterPageExtension.unregister(extension));
    RegisterTenantAccessGate(gate);
    undo.push(() => tenantAccess.RegisterTenantAccessGate.unregister(gate));
  });
  await RunWithModuleContext({ module: OTHER }, async () => {
    const own = PageController("mreg-other-settings", {
      displayName: "Not the module's",
      category: workspaceSettingsCategory,
    });
    const ownMetadata = GetMetadata(own, PageMetadata);
    await ownMetadata.Register();
    undo.push(() => ownMetadata.Dispose());
    const declared = PageController("mreg-workspaces", {
      displayName: "Workspaces",
      description: "Every workspace of the app.",
      module: ID,
    });
    const declaredMetadata = GetMetadata(declared, PageMetadata);
    await declaredMetadata.Register();
    undo.push(() => declaredMetadata.Dispose());
    const section = Category("mreg-section", {
      displayName: "Section",
      module: ID,
    });
    undo.push(() => pageInternal.RegisterCategory.unregister(section));
    const filed = PageController("mreg-zeta", {
      displayName: "Zeta",
      module: ID,
      category: section,
      order: -1,
    });
    const filedMetadata = GetMetadata(filed, PageMetadata);
    await filedMetadata.Register();
    undo.push(() => filedMetadata.Dispose());
  });
  return undo;
}

describe("[unit] mockup modules read from the DMS registries", () => {
  let undo: Array<() => void> = [];

  before(async () => {
    undo = await registerFakeModules();
  });

  after(() => {
    for (const restore of undo) restore();
  });

  it("states an installed module's root, settings pages, extensions and tenancy from what its AntelopeJS module registered (fails when the state is not read from the registries, or a settings page is not attributed to the module that registered it)", () => {
    const state = installedState([OWNER]);

    expect(state?.root).to.deep.equal({
      id: ID,
      title: "SaaS",
      icon: "i-ph-buildings",
      description: "Workspaces, plans and subscription billing.",
    });
    expect(state?.title).to.equal("SaaS");
    expect(state?.tenancy).to.equal(true);
    expect(
      state?.settings.map((entry) => [entry.id, entry.kind]),
    ).to.deep.equal([
      ["settings.workspace.mreg-billing", "page"],
      ["settings.workspace.mreg-data-export", "page"],
      ["settings.workspace.mreg-general", "page"],
      ["settings.workspace.mreg-group", "category"],
    ]);
    expect(
      state?.settings.filter((entry) => entry.kind === "page"),
    ).to.deep.equal(
      [BILLING, EXPORT, GENERAL].map((id) => ({
        id: `settings.workspace.${id}`,
        title: {
          [BILLING]: "Billing",
          [EXPORT]: "Data export",
          [GENERAL]: "General",
        }[id],
        icon: "i-ph-gear",
        kind: "page",
        category: "settings.workspace",
      })),
    );
    expect(state?.extensions).to.deep.equal([
      { name: "MreqMembersExtension", target: "settings.workspace.members" },
    ]);
  });

  it("leaves out a hidden settings page and a hidden settings category, as the menu does (fails when a settings entry registered with hidden is listed as the module's)", () => {
    const ids = installedState([OWNER])?.settings.map((entry) => entry.id);

    expect(ids).to.not.include(`settings.workspace.${HIDDEN_SETTING}`);
    expect(ids).to.not.include(`settings.workspace.${HIDDEN_GROUP}`);
    expect(ids).to.include(`settings.workspace.${GENERAL}`);
  });

  it("leaves out the settings page of another module, a hidden page, and every page under /settings from its pages, and files a page that declares the module under the module root (fails when ownership is ignored or a page declaring the module is lost)", () => {
    const state = installedState([OWNER]);

    expect(state?.settings.map((entry) => entry.id)).to.not.include(
      "settings.workspace.mreg-other-settings",
    );
    expect(
      state?.pages.find((page) => page.id.endsWith("mreg-workspaces")),
    ).to.deep.equal({
      id: `modules.${ID}.mreg-workspaces`,
      title: "Workspaces",
      description: "Every workspace of the app.",
      category: `modules.${ID}`,
      blocks: [],
    });
  });

  it("reads nothing as the module's when no running module has its package, and states it as missing with the install command and a warning (fails when a module the runtime does not run is drawn as installed)", () => {
    const context = {
      ...moduleContext({ catalog: CATALOG }),
      registry: readRegistrySnapshot(),
    };
    const [state] = moduleStates([ID], context);
    const { warnings } = compileModules([ID], context);

    expect(state).to.deep.equal({
      kind: "catalog",
      installed: false,
      id: ID,
      package: PACKAGE,
      icon: "i-ph-buildings",
      title: `$modules.store.catalog.${ID}.title`,
      command: `ajs project modules add ${PACKAGE}`,
    });
    expect(warnings).to.have.length(1);
    expect(warnings[0]?.path).to.equal("/modules/0");
    expect(warnings[0]?.message).to.contain(
      `ajs project modules add ${PACKAGE}`,
    );
  });

  it("reads the pages an installed module owns from the registries and leaves out the ones the spec's extensions already read, and reads none for a module the project does not run (fails when a page of an installed module is not read, one already in `live` is read twice, or a missing module's pages are read)", async () => {
    const page = `modules.${ID}.mreg-workspaces`;
    const running = {
      ...moduleContext({ catalog: CATALOG }),
      runtime: [runningModule(PACKAGE, OWNER)],
      registry: readRegistrySnapshot(),
    };
    const missing = { ...running, runtime: [] };

    const read = await readModulePages([ID], running);
    const extended = await readModulePages([ID], {
      ...running,
      live: new Map(read),
    });

    expect([...read.keys()]).to.include(page);
    expect(read.get(page)?.title).to.equal("Workspaces");
    expect([...extended.keys()]).to.deep.equal([]);
    expect([...(await readModulePages([ID], missing)).keys()]).to.deep.equal(
      [],
    );
  });

  it("names no tenancy for a module that owns no tenant access gate (fails when every installed module is multi-tenant)", () => {
    expect(installedState([OTHER])?.tenancy).to.equal(undefined);
  });
});

describe("[unit] an installed module's menu read from the registries", () => {
  let undo: Array<() => void> = [];

  before(async () => {
    undo = await registerFakeModules();
  });

  after(() => {
    for (const restore of undo.reverse()) restore();
  });

  it("lists the pages in menu order, not full-id order, and the categories they sit under (fails when the pages stay in full-id order or the module's categories are not stated)", () => {
    const state = installedState([OWNER]);

    expect(state?.categories).to.deep.equal([
      {
        id: `modules.${ID}.mreg-section`,
        title: "Section",
        category: `modules.${ID}`,
      },
    ]);
    expect(state?.pages.map((page) => page.id)).to.deep.equal([
      `modules.${ID}.mreg-section.mreg-zeta`,
      `modules.${ID}.mreg-workspaces`,
    ]);
  });
});

describe("[unit] an installed module's header read from its root", () => {
  const OWNER_ID = "mroot-owner";
  const catalog = [
    {
      id: ID,
      package: PACKAGE,
      icon: "i-ph-package",
      category: "business",
      description: "Described by npm.",
    },
  ];

  function stateOf(root: {
    title: string;
    icon?: string;
    description?: string;
  }): MockupInstalledModule | undefined {
    const context = {
      ...moduleContext({ catalog }),
      runtime: [runningModule(PACKAGE, OWNER_ID)],
      registry: {
        ...NO_MODULES.registry,
        modules: [{ id: ID, owner: OWNER_ID, ...root }],
      },
    };
    const [state] = moduleStates([ID], context);
    return state?.kind === "catalog" && state.installed ? state : undefined;
  }

  it("takes the title, the icon and the description the root registers, over the catalog's icon and npm's description (fails when the sidebar shows the catalog's icon for a module whose root names its own)", () => {
    const state = stateOf({
      title: "$saas.title",
      icon: "i-ph-buildings",
      description: "$saas.description",
    });

    expect(state).to.include({
      title: "$saas.title",
      icon: "i-ph-buildings",
      description: "$saas.description",
    });
  });

  it("falls back to the catalog's icon and npm's description for what the root leaves out (fails when a root without an icon draws none)", () => {
    const state = stateOf({ title: "SaaS" });

    expect(state).to.include({
      title: "SaaS",
      icon: "i-ph-package",
      description: "Described by npm.",
    });
  });
});
