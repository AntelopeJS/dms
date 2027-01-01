import {
  ancestorsOf,
  hasTenancy,
  leadOf,
  menuModule,
  type MockupModule,
  type MockupSpec,
  type MockupSpecPage,
  pageGraph,
  placePages,
} from "../../mockup";

/** What a drawing of a mockup draws: the id of each page the viewer draws, in the menu's order, and the tenant SaaS mode draws them as. */
export interface ExportPlan {
  pages: string[];
  /** The id of a tenant of the spec's `fixtures.tenants`. */
  tenant?: string;
}

/** Why a plan could not be made from the tenant asked. */
export type PlanRefusal =
  | { kind: "no_saas" }
  | { kind: "unknown_tenant"; id: string; known: string[] }
  | { kind: "no_pages" };

export type PlanResult =
  | { ok: true; plan: ExportPlan }
  | { ok: false; refusal: PlanRefusal };

/** Each page of `pages` keyed by id to the id of its outermost parent among them, itself for a top page. */
function rootsOf(pages: readonly MockupSpecPage[]): Map<string, string> {
  const graph = pageGraph(pages);
  return new Map(
    pages.map((page) => [
      page.id,
      ancestorsOf(page.id, graph).at(-1) ?? page.id,
    ]),
  );
}

/**
 * The pages of one group: those whose parent it does not hold, as `inOrder`
 * sorts them, each followed by the ones under it in `pages` order.
 */
function withSubPages(
  pages: readonly MockupSpecPage[],
  inOrder: (tops: MockupSpecPage[]) => MockupSpecPage[] = (tops) => tops,
): MockupSpecPage[] {
  const roots = rootsOf(pages);
  const tops = pages.filter(
    (page) => page.parent === undefined || !roots.has(page.parent),
  );
  return inOrder(tops).flatMap((top) => [
    top,
    ...pages.filter(
      (under) => under.id !== top.id && roots.get(under.id) === top.id,
    ),
  ]);
}

/** The app's top pages as its menu lists them: those in no known category, then each category's in the spec's order. */
function menuOrder(
  tops: readonly MockupSpecPage[],
  categories: readonly { id: string }[],
): MockupSpecPage[] {
  const known = new Set(categories.map((category) => category.id));
  const sectionOf = (page: MockupSpecPage) =>
    page.category !== undefined && known.has(page.category)
      ? page.category
      : undefined;
  return [
    ...tops.filter((page) => sectionOf(page) === undefined),
    ...categories.flatMap((category) =>
      tops.filter((page) => sectionOf(page) === category.id),
    ),
  ];
}

/** A page the viewer draws, one per entry of the menu (one for the pages that extend one target), and the module of the mockup whose root lists it; none for a page of the app's menu, or of a module the mockup does not hold. */
interface Placed {
  page: MockupSpecPage;
  module?: string;
}

/** The pages the viewer draws, one per entry, with where each is listed among the mockup's `modules`. */
function placedPages(
  spec: MockupSpec,
  modules: readonly MockupModule[],
): Placed[] {
  const ids = modules.map((module) => module.id);
  const held = (module: string | undefined): Pick<Placed, "module"> =>
    module !== undefined && ids.includes(module) ? { module } : {};
  return placePages(ids, spec.pages).map((entry): Placed => {
    const page = leadOf(entry);
    if (entry.kind === "page") {
      return {
        page,
        ...(entry.place.kind === "module" && held(entry.place.module)),
      };
    }
    return { page, ...held(menuModule(entry.menu)) };
  });
}

/**
 * The pages the viewer draws of `spec`, in the menu's order: the app's own
 * first, then each of the mockup's modules in its order, each page followed
 * by its sub-pages. A module's pages are those added to it and those that
 * extend one of its pages; a sub-page a module holds comes there, not under
 * its parent.
 */
function menuPages(
  spec: MockupSpec,
  installed: readonly MockupModule[],
  placed: readonly Placed[],
): MockupSpecPage[] {
  const pagesOf = (module: string | undefined): MockupSpecPage[] =>
    placed.filter((entry) => entry.module === module).map(({ page }) => page);
  return [
    ...withSubPages(pagesOf(undefined), (tops) =>
      menuOrder(tops, spec.categories ?? []),
    ),
    ...installed.flatMap((module) => withSubPages(pagesOf(module.id))),
  ];
}

function tenantOf(
  spec: MockupSpec,
  modules: readonly MockupModule[],
  id: string | undefined,
): { ok: true; tenant?: string } | PlanRefusal {
  const tenancy = hasTenancy(modules);
  if (id !== undefined && !tenancy) return { kind: "no_saas" };
  if (!tenancy) return { ok: true };
  const tenants = spec.fixtures?.tenants ?? [];
  if (id === undefined) {
    const first = tenants[0];
    return first ? { ok: true, tenant: first.id } : { ok: true };
  }
  if (!tenants.some((tenant) => tenant.id === id)) {
    return {
      kind: "unknown_tenant",
      id,
      known: tenants.map((tenant) => tenant.id),
    };
  }
  return { ok: true, tenant: id };
}

/**
 * What a drawing of `spec` draws, as {@link ExportPlan} says. `saasTenant`
 * draws every page as that tenant, the first one of the fixtures when absent,
 * once a module provides tenancy. `modules` are the mockup's modules as the
 * viewer draws them: see `moduleStates`.
 */
export function planExport(
  spec: MockupSpec,
  saasTenant: string | undefined,
  modules: readonly MockupModule[],
): PlanResult {
  const tenant = tenantOf(spec, modules, saasTenant);
  if (!("ok" in tenant)) return { ok: false, refusal: tenant };
  const pages = menuPages(spec, modules, placedPages(spec, modules));
  if (pages.length === 0) return { ok: false, refusal: { kind: "no_pages" } };
  return {
    ok: true,
    plan: {
      pages: pages.map((page) => page.id),
      ...(tenant.tenant !== undefined && { tenant: tenant.tenant }),
    },
  };
}

/** One line saying why `refusal` stops an export. */
export function describeRefusal(refusal: PlanRefusal): string {
  switch (refusal.kind) {
    case "no_saas":
      return 'saasTenant draws a page in SaaS mode, which a mockup has once a module that provides tenancy, such as "saas", is installed in the project.';
    case "unknown_tenant":
      return `No tenant of the spec's fixtures.tenants has the id "${refusal.id}". Its tenants: ${refusal.known.join(", ") || "none"}.`;
    case "no_pages":
      return "The mockup has no page to export.";
  }
}
