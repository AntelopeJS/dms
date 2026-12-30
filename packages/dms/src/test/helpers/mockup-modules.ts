import { GetMetadata } from "@antelopejs/interface-core";
import { RunWithModuleContext } from "@antelopejs/interface-core/modules";
import type { Component } from "@antelopejs/interface-dms/component";
import {
  internal as pageInternal,
  type ModuleInfo,
  PageController,
  PageMetadata,
  RegisterModule,
} from "@antelopejs/interface-dms/page";
import { moduleRootCategories } from "@antelopejs/interface-dms/page/internal/registry";
import type { RegistrySnapshot } from "../../implementations/dms/services";
import type { LiveChild, RegisteredPage } from "../../types";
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
  live = NO_MODULES.live,
  projectKind = NO_MODULES.projectKind,
  settings,
  modulePages,
}: {
  running?: readonly string[];
  registry?: RegistrySnapshot;
  declarations?: ReadonlyMap<string, StoreDeclaration>;
  catalog?: readonly DescribedCatalogEntry[];
  live?: ModuleContext["live"];
  projectKind?: ModuleContext["projectKind"];
  settings?: ModuleContext["settings"];
  modulePages?: ModuleContext["modulePages"];
} = {}): ModuleContext {
  return {
    catalog,
    declarations,
    projectKind,
    registry,
    live,
    ...(settings && { settings }),
    ...(modulePages && { modulePages }),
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

/** A real block of a registered page: its key, the component it draws, and its children. */
export function liveBlock(
  id: string,
  children: LiveChild[] = [],
  componentName = `dms-${id}`,
): LiveChild {
  return {
    id,
    componentName,
    options: { title: id },
    ...(children.length > 0 && { children }),
  };
}

/** A page the project registers, as the real dashboard serves it, served under `/dms/pages/<slug>`. */
export function registeredPage(
  id: string,
  components: LiveChild[],
  extra: Partial<RegisteredPage> = {},
): RegisteredPage {
  return {
    id,
    title: `$page.${id}.title`,
    api: `/dms/pages/${id.replaceAll(".", "/")}`,
    components,
    ...extra,
  };
}

/** The registered pages `pages` as a context holds them, by full id. */
export function livePages(
  ...pages: RegisteredPage[]
): ReadonlyMap<string, RegisteredPage> {
  return new Map(pages.map((page) => [page.id, page]));
}

/** Registers, as `owner`, the root `info` and one page filed under it that declares `components`; answers how to undo it. */
export async function registerModule(
  owner: string,
  info: ModuleInfo,
  components: Record<string, Component>,
): Promise<Array<() => void>> {
  const undo: Array<() => void> = [];
  await RunWithModuleContext({ module: owner }, async () => {
    const root = RegisterModule(info);
    undo.push(() => {
      pageInternal.RegisterModule.unregister(info);
      pageInternal.RegisterCategory.unregister(root);
      moduleRootCategories.delete(info.id);
    });
    const page = PageController(`${info.id}-page`, {
      displayName: info.title,
      module: info.id,
    });
    const metadata = GetMetadata(page, PageMetadata);
    for (const [key, component] of Object.entries(components)) {
      metadata.SetComponent(key, component);
    }
    await metadata.Register();
    undo.push(() => metadata.Dispose());
  });
  return undo;
}
