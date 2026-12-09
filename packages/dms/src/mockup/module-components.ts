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
import type { RegistrySnapshot } from "../implementations/dms/services";
import type { RuntimeModule } from "../store";
import { descriptorOfComponent, readCatalog } from "./block-catalog";
import { DMS_PACKAGE, runningModuleIds } from "./module-install";

/** A custom component an installed module registers, as the mockup's Components tab draws its card. */
export interface MockupModuleComponent {
  /** The name the component is registered under, which a `madeOf` names it by. */
  componentName: string;
  /** The id of the module's `RegisterModule` root. */
  module: string;
  /** The root's title as registered, an i18n key included. */
  moduleTitle: string;
  /** The name `.meta()` gives the component, its component name when it gives none. */
  name: string;
  description?: string;
  icon?: string;
  level?: ComponentLevel;
  madeOf?: string[];
}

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

function moduleComponent(
  componentName: string,
  { name, description, icon, level, madeOf }: ComponentMetadata,
  root: ModuleRoot,
): MockupModuleComponent {
  return {
    componentName,
    module: root.id,
    moduleTitle: root.title,
    name,
    ...(description !== undefined && { description }),
    ...(icon !== undefined && { icon }),
    ...(level !== undefined && { level }),
    ...(madeOf !== undefined && { madeOf: [...madeOf] }),
  };
}

/**
 * The custom components the modules of `registry` register, each once, the
 * first found kept: for every `RegisterModule` root but those the DMS itself
 * registers, the components of its pages and of its module's page extensions
 * that no registered block type draws.
 */
export function readModuleComponents(
  registry: RegistrySnapshot,
  runtime: readonly RuntimeModule[],
): MockupModuleComponent[] {
  const dms = runningModuleIds(DMS_PACKAGE, runtime);
  const catalog = readCatalog();
  const found = new Map<string, MockupModuleComponent>();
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
      found.set(
        componentName,
        moduleComponent(componentName, component.metadata, root),
      );
    }
  }
  return [...found.values()];
}
