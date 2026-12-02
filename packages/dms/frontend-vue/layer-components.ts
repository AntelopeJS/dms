import { defineAsyncComponent, type Component } from "vue";
import type { DmsFrontendSdk } from "#dms/frontend-module";
import { buildComponents as authBuildComponents } from "./layers/dms-auth/app/entries/component-registry";
import { buildComponents as layoutBuildComponents } from "./layers/dms-layout/app/entries/component-registry";
import { buildComponents as onboardingBuildComponents } from "./layers/dms-onboarding/app/entries/component-registry";
import { buildComponents as uiBuildComponents } from "./layers/dms-ui/app/entries/component-registry";
import { markInternalComponent } from "./layers/dms-ui/app/build/registry/pageComponents";

/** The `componentPrefix` of `dms.frontend.ts`, which the engine puts before each name this module registers. */
export const COMPONENT_PREFIX = "Dms";

export interface VueModule {
  default: Component;
}

export type VueLoader = () => Promise<VueModule>;

const components = {
  ...import.meta.glob<VueModule>([
    "./layers/**/app/components/**/*.vue",
    "!./layers/dms-ui/app/components/form/components/ImagePresentation.vue",
  ]),
  ...uiBuildComponents,
  ...layoutBuildComponents,
  ...authBuildComponents,
  ...onboardingBuildComponents,
};

export function pascalCase(path: string): string {
  return path
    .replace(/\.vue$/, "")
    .split(/[./_-]+/)
    .filter(Boolean)
    .map((part) => `${part[0].toUpperCase()}${part.slice(1)}`)
    .join("");
}

function componentName(path: string): string {
  const relativePath = path.replace(
    /^.*\/(?:components|build\/components)\//,
    "",
  );
  return pascalCase(relativePath.split("/").at(-1) ?? relativePath);
}

export function sortedEntries(
  loaders: Record<string, VueLoader>,
): Array<[string, VueLoader]> {
  return Object.entries(loaders).sort(([left], [right]) =>
    left.localeCompare(right),
  );
}

export function lazyComponent(loader: VueLoader): Component {
  return defineAsyncComponent(async () => (await loader()).default);
}

const COMPONENT_ALIASES: Record<
  ReturnType<typeof componentName>,
  Parameters<DmsFrontendSdk["registerComponent"]>[0]
> = {
  ActivityFeed: "ActivityFeedBlock",
  SectionPanel: "SectionBlock",
  FieldRow: "FieldRowBlock",
};

/**
 * Registers every component of the DMS layers under its file name, and
 * three under an alias too; the engine prefixes each name with
 * {@link COMPONENT_PREFIX}. A page may draw the public ones and the
 * `DMS_PAGE_SECTIONS`.
 */
export function registerComponents(
  sdk: Pick<DmsFrontendSdk, "registerComponent">,
): void {
  const names = new Map<string, string>();
  for (const [path, loader] of sortedEntries(components)) {
    const name = componentName(path);
    const previousPath = names.get(name);
    if (previousPath) {
      throw new Error(
        `Duplicate component name ${name}: ${previousPath}, ${path}`,
      );
    }
    names.set(name, path);
    const component = lazyComponent(loader);
    if (path.includes("/app/build/"))
      markInternalComponent(`${COMPONENT_PREFIX}${name}`, component);
    sdk.registerComponent(name, component);
    const alias = COMPONENT_ALIASES[name];
    if (alias) sdk.registerComponent(alias, component);
  }
}
