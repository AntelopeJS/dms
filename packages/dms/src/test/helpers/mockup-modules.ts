import type { RegistrySnapshot } from "../../implementations/dms/registry-snapshot";
import { type ModuleContext, NO_MODULES } from "../../mockup";
import type {
  DescribedCatalogEntry,
  RuntimeModule,
  StoreDeclaration,
} from "../../store";

/** The catalog entries the unit tests read specs against. */
export const TEST_CATALOG: readonly DescribedCatalogEntry[] = [
  {
    id: "ai",
    package: "@antelopejs/dms-assistant",
    icon: "i-ph-robot",
    category: "ai",
  },
  {
    id: "mailing",
    package: "@antelopejs/dms-mailing",
    icon: "i-ph-envelope-simple",
    category: "communication",
  },
  {
    id: "media",
    package: "@antelopejs/dms-media",
    icon: "i-ph-images",
    category: "content",
  },
  {
    id: "saas",
    package: "@antelopejs/dms-saas",
    icon: "i-ph-buildings",
    category: "business",
  },
];

/** The AntelopeJS module id the unit tests run dms-saas as. */
export const SAAS_MODULE_ID = "dms-saas-test";

/** A runtime module that runs `packageName`, as the store lists one installed from npm. */
export function runningModule(
  packageName: string,
  id = packageName,
): RuntimeModule {
  return {
    id,
    packageName,
    isPackageSource: true,
    status: "active",
    localPath: "/work/module",
  };
}

/** What dms-saas registers in the DMS runtime, as the registries hold it, filed under `owner`. */
export function saasRegistry(owner: string): RegistrySnapshot {
  const entry = (
    fullId: string,
    title: string,
    icon: string,
    category: string,
  ) => ({
    fullId,
    title,
    icon,
    category,
    hidden: false,
    owner,
    blocks: [],
  });
  return {
    modules: [
      {
        id: "saas",
        title: "SaaS",
        description: "Workspaces, plans and subscription billing.",
        icon: "i-ph-buildings",
        owner,
      },
    ],
    categories: [],
    pages: [
      entry(
        "settings.workspace.general",
        "General",
        "i-ph-sliders-horizontal",
        "settings.workspace",
      ),
      entry(
        "settings.workspace.billing",
        "Billing",
        "i-ph-currency-eur",
        "settings.workspace",
      ),
      entry(
        "settings.workspace.data-export",
        "Data export",
        "i-ph-download-simple",
        "settings.workspace",
      ),
    ],
    extensions: [
      { name: "MembersExtension", target: "settings.workspace.members", owner },
    ],
    tenantGates: [{ id: "saas", owner }],
  };
}

/**
 * A module context over {@link TEST_CATALOG}: `running` lists the catalog ids
 * of the modules the runtime runs, `registry` what the DMS registries hold.
 */
export function moduleContext({
  running = [],
  registry = NO_MODULES.registry,
  declarations = new Map<string, StoreDeclaration>(),
  catalog = TEST_CATALOG,
}: {
  running?: readonly string[];
  registry?: RegistrySnapshot;
  declarations?: ReadonlyMap<string, StoreDeclaration>;
  catalog?: readonly DescribedCatalogEntry[];
} = {}): ModuleContext {
  return {
    catalog,
    declarations,
    registry,
    runtime: running.flatMap((id) => {
      const entry = catalog.find((candidate) => candidate.id === id);
      return entry
        ? [
            runningModule(
              entry.package,
              id === "saas" ? SAAS_MODULE_ID : entry.package,
            ),
          ]
        : [];
    }),
  };
}

/** A context in which dms-saas runs and has registered what it does. */
export function saasContext(): ModuleContext {
  return moduleContext({
    running: ["saas"],
    registry: saasRegistry(SAAS_MODULE_ID),
  });
}
