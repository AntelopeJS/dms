import { Logging } from "@antelopejs/interface-core/logging";
import type {
  Component,
  ComponentMetadata,
} from "@antelopejs/interface-dms/component";
import type { ComponentLevel } from "@antelopejs/interface-dms/component-anatomy";
import {
  getDeclaredComponentChildren,
  getDeclaredComponentInfo,
} from "@antelopejs/interface-dms/page/internal/component-target";
import {
  pageExtensionOwnerOf,
  pageExtensions,
  pageMetadataByFullId,
} from "@antelopejs/interface-dms/page/internal/registry";
import {
  type RegistrySnapshot,
  readRegistrySnapshot,
} from "../implementations/dms/services";
import { listRuntimeModules, type RuntimeModule } from "../store";
import { descriptorOfComponent, readCatalog } from "./block-catalog";
import type { MockupModuleComponent } from "./module-component";
import { DMS_PACKAGE, runningModuleIds } from "./module-install";

type ModuleRoot = RegistrySnapshot["modules"][number];

/** `component` and every component it nests, parents first, leaving out those `seen` holds. */
function withNested(component: Component, seen: Set<Component>): Component[] {
  if (seen.has(component)) return [];
  seen.add(component);
  return [
    component,
    ...getDeclaredComponentChildren(component).flatMap((child) =>
      withNested(child.component, seen),
    ),
  ];
}

/**
 * The components of the pages filed under `root`, then those of the page
 * extensions the AntelopeJS module that registered `root` registers, each
 * followed by what it nests.
 */
function componentsOf(
  root: ModuleRoot,
  registry: RegistrySnapshot,
): Component[] {
  const declared = registry.pages
    .filter((page) => page.module === root.id)
    .flatMap((page) =>
      Object.values(pageMetadataByFullId.get(page.fullId)?.components ?? {}),
    );
  const extended =
    root.owner === undefined
      ? []
      : [...pageExtensions.values()]
          .flat()
          .filter((info) => pageExtensionOwnerOf(info) === root.owner)
          .flatMap((info) => info.components.map((entry) => entry.component));
  const seen = new Set<Component>();
  return [...declared, ...extended].flatMap((component) =>
    withNested(component, seen),
  );
}

/** What was last logged for each component name, so a component that stays half declared is told once. */
const logged = new Map<string, string>();

/**
 * The `level` of `metadata` when it declares a component as reusable, which is
 * to declare a `level` or a `sample`, and declares both. A component that
 * declares neither is left out silently; one that declares only one is left
 * out and says once which field it lacks.
 */
function reusableLevel(
  componentName: string,
  { level, sample }: ComponentMetadata,
): ComponentLevel | undefined {
  if (level !== undefined && sample !== undefined) return level;
  if (level === undefined && sample === undefined) return undefined;
  const lacking = level === undefined ? "level" : "sample";
  if (logged.get(componentName) !== lacking) {
    logged.set(componentName, lacking);
    Logging.Warn(
      `[DMS] the Components tab lists no card for component "${componentName}": it declares a reusable component but no ${lacking}`,
    );
  }
  return undefined;
}

function moduleComponent(
  componentName: string,
  { name, description, icon, madeOf }: ComponentMetadata,
  level: ComponentLevel,
  root: ModuleRoot,
): MockupModuleComponent {
  return {
    componentName,
    module: root.id,
    moduleTitle: root.title,
    name,
    level,
    ...(description !== undefined && { description }),
    ...(icon !== undefined && { icon }),
    ...(madeOf !== undefined && { madeOf: [...madeOf] }),
  };
}

/** A reusable custom component the modules register: its card, and the declaration its sample is read from. */
export interface ReusableComponent {
  entry: MockupModuleComponent;
  component: Component;
}

/**
 * The reusable custom components the modules of `registry` register, each
 * once, the first found kept: for every `RegisterModule` root but those the
 * DMS itself registers, the components of its pages and of its module's page
 * extensions that no registered block type draws and whose `.meta()` declares
 * both a `level` and a `sample`.
 */
export function readReusableComponents(
  registry: RegistrySnapshot,
  runtime: readonly RuntimeModule[],
): ReusableComponent[] {
  const dms = runningModuleIds(DMS_PACKAGE, runtime);
  const catalog = readCatalog();
  const found = new Map<string, ReusableComponent>();
  for (const root of registry.modules) {
    if (root.owner !== undefined && dms.has(root.owner)) continue;
    for (const component of componentsOf(root, registry)) {
      const { componentName } = getDeclaredComponentInfo(component);
      if (
        componentName === undefined ||
        found.has(componentName) ||
        descriptorOfComponent(componentName, catalog) !== undefined
      ) {
        continue;
      }
      const level = reusableLevel(componentName, component.metadata);
      if (level === undefined) continue;
      found.set(componentName, {
        entry: moduleComponent(componentName, component.metadata, level, root),
        component,
      });
    }
  }
  return [...found.values()];
}

/** The cards of {@link readReusableComponents}, as a mockup's state carries them. */
export function readModuleComponents(
  registry: RegistrySnapshot,
  runtime: readonly RuntimeModule[],
): MockupModuleComponent[] {
  return readReusableComponents(registry, runtime).map(({ entry }) => entry);
}

/** The reusable custom components the running project registers now. */
export async function readRegisteredComponents(): Promise<ReusableComponent[]> {
  return readReusableComponents(readRegistrySnapshot(), [
    ...(await listRuntimeModules()).values(),
  ]);
}
