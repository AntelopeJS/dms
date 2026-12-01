import { z } from "zod";
import { bundledCatalog } from "../store/catalog";
import type { MockupModule, MockupSpecModule, ModuleWidget } from "./model";
import { SIDEBAR_WIDGET_DEFAULT_HEIGHT } from "./model";
import { manifestOf } from "./module-manifests";
import { isCatalogModule } from "./modules";
import { checkSketch } from "./sketch";

/** The icon of a custom module that names none. */
export const DEFAULT_MODULE_ICON = "i-ph-squares-four";

/**
 * The widget the viewer draws for `widget`: a sketch under the sketch rules,
 * its markup written back from the check, its height the sidebar's default
 * when it names none. Markup or CSS the check refuses is emitted empty, so
 * none of it reaches the frame.
 */
export function drawnWidget(widget: ModuleWidget): ModuleWidget {
  if (widget.kind !== "sketch") return widget;
  const checked = checkSketch(
    widget.css === undefined
      ? { html: widget.html }
      : { html: widget.html, css: widget.css },
  );
  const drawn = checked.ok ? checked.sketch : { html: "" };
  return {
    id: widget.id,
    kind: "sketch",
    position: widget.position,
    html: drawn.html,
    height: widget.height ?? SIDEBAR_WIDGET_DEFAULT_HEIGHT,
    ...(widget.title !== undefined && { title: widget.title }),
    ...(drawn.css !== undefined && { css: drawn.css }),
  };
}

/**
 * The modules of a spec as the viewer draws them, in the spec's order. A
 * catalog module takes its title, description, tenancy, widgets and settings
 * pages from its fixed manifest, and its package and icon from the catalog. An
 * id the catalog lacks and a catalog id listed again are left out: a spec
 * holding either is refused, and only a raw spec's strings reach here that
 * way.
 */
export function moduleStates(
  modules: readonly MockupSpecModule[],
): MockupModule[] {
  const catalog = bundledCatalog();
  const seen = new Set<string>();
  return modules.flatMap((entry): MockupModule[] => {
    if (!isCatalogModule(entry)) {
      return [
        {
          id: entry.id,
          title: entry.title,
          icon: entry.icon ?? DEFAULT_MODULE_ICON,
          ...(entry.description !== undefined && {
            description: entry.description,
          }),
          widgets: [],
          settings: [],
        },
      ];
    }
    const found = catalog.find((candidate) => candidate.id === entry);
    const manifest = manifestOf(entry);
    if (!found || !manifest || seen.has(entry)) return [];
    seen.add(entry);
    return [
      {
        id: found.id,
        title: manifest.title,
        icon: found.icon,
        description: manifest.description,
        package: found.package,
        ...(manifest.tenancy && { tenancy: true }),
        widgets: manifest.widgets.map(drawnWidget),
        settings: manifest.settings,
      },
    ];
  });
}

/** Whether a module of `modules` makes the app multi-tenant, so the viewer shows it in SaaS mode. */
export function hasTenancy(modules: readonly MockupSpecModule[]): boolean {
  return moduleStates(modules).some((module) => module.tenancy === true);
}

/** A catalog module a spec lists, with the npm package that installs it. */
export interface ListedCatalogModule {
  id: string;
  package: string;
}

/**
 * The catalog modules a raw spec's `modules` lists, in its order, each with
 * its package. A custom module and an id the catalog lacks are left out.
 */
export function listedCatalogModules(modules: unknown): ListedCatalogModule[] {
  const ids = z
    .array(z.unknown())
    .catch([])
    .parse(modules)
    .flatMap((entry) => {
      const id = z.string().safeParse(entry);
      return id.success ? [id.data] : [];
    });
  return moduleStates(ids).flatMap((module) =>
    module.package === undefined
      ? []
      : [{ id: module.id, package: module.package }],
  );
}
