import { z } from "zod";
import {
  type AnnotationInSpec,
  hasTenancy,
  leadOf,
  menuModule,
  type MockupModule,
  type MockupNode,
  type MockupSpec,
  type MockupSpecPage,
  placePages,
} from "../../mockup";

/** What `mockup_export_pdf` and the viewer's Export PDF button ask of an export. */
export const exportOptionsSchema = z
  .object({
    pages: z
      .array(z.string().min(1))
      .min(1)
      .optional()
      .describe("The page ids to print. Default: every page."),
    annotations: z
      .boolean()
      .describe("Print each page's open annotations under its screen."),
    saasTenant: z
      .string()
      .min(1)
      .optional()
      .describe(
        "The id of a tenant of the spec's fixtures.tenants to draw every page as, in SaaS mode. Needs a module that provides tenancy, such as saas, to be installed in the project. Default: the first tenant, when one is.",
      ),
    includeSchema: z
      .boolean()
      .describe(
        "End with the data model (ERD and entity table) when the spec has entities.",
      ),
  })
  .strict();

export type ExportOptions = z.infer<typeof exportOptionsSchema>;

/** Where a page sits in the app's menu, which the contents group pages by. */
type GroupKind = "app" | "custom" | "catalog";

/** A section of the contents: the app's own pages, or one module's. */
export interface ExportGroup {
  /** The section's number, from 1 in contents order. */
  number: number;
  title: string;
  kind: GroupKind;
  /** The screens of the group, in the order the PDF prints them. */
  screens: ExportScreen[];
}

/** A note pinned on a screen, numbered as the viewer numbers its pin: by its rank among all the mockup's notes. */
export interface ExportNote {
  number: number;
  text: string;
}

/** One page of the PDF that shows a screen of the mockup. */
export interface ExportScreen {
  /** `<group>.<index>`, such as `2.1`. */
  number: string;
  pageId: string;
  title: string;
  /** The menu path down to the page: its module or section, its parents, then the page. */
  path: string[];
  /** How the screen is drawn: its group's kind, its data, and its tenant in SaaS mode. */
  mode: string[];
  /** The blocks of the page's tree, each type once with its count. */
  blocks: string[];
  notes: ExportNote[];
}

/** A field of an entity as the schema table and the ERD print it. */
export interface ExportField {
  name: string;
  type: string;
  /** The entity a `ref` field points at. */
  to?: string;
}

export interface ExportEntity {
  name: string;
  tenantScoped: boolean;
  fields: ExportField[];
}

/** What one PDF holds, in print order: the cover, the screens by group, then the data model. */
export interface ExportPlan {
  title: string;
  date: string;
  counts: { pages: number; modules: number; entities: number };
  groups: ExportGroup[];
  /** The tenant the screens are drawn as, by its name. */
  tenant?: { id: string; name: string };
  schema?: ExportEntity[];
}

/** Why a plan could not be made from the options asked. */
export type PlanRefusal =
  | { kind: "unknown_pages"; ids: string[]; known: string[] }
  | { kind: "no_saas" }
  | { kind: "unknown_tenant"; id: string; known: string[] }
  | { kind: "no_pages" };

export type PlanResult =
  | { ok: true; plan: ExportPlan }
  | { ok: false; refusal: PlanRefusal };

const APP_GROUP = "App";
const SETTINGS_SECTION = "Settings";
const SKETCH_TYPE = "sketch";
const CUSTOM_PAGE_BLOCK = "Custom page (sketch)";

const DATE_FORMAT = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

function nodeLabel(node: MockupNode): string {
  if (node.type === SKETCH_TYPE) return "Sketch";
  return node.componentName ?? node.type ?? "Block";
}

/**
 * The blocks of the spec pages that fill one screen, each label once with
 * `×n` when it repeats, in tree order: one page, or the pages that extend one
 * target.
 */
function blockList(pages: readonly MockupSpecPage[]): string[] {
  const counts = new Map<string, number>();
  const count = (label: string): void => {
    counts.set(label, (counts.get(label) ?? 0) + 1);
  };
  const visit = (nodes: readonly MockupNode[]): void => {
    for (const node of nodes) {
      count(nodeLabel(node));
      visit(node.children ?? []);
    }
  };
  for (const page of pages) {
    if (page.custom === true) count(CUSTOM_PAGE_BLOCK);
    else visit(page.tree);
  }
  return [...counts].map(([label, total]) =>
    total > 1 ? `${label} ×${total}` : label,
  );
}

/** The outermost parent of `page`, itself for a top page. */
function rootPage(
  page: MockupSpecPage,
  byId: ReadonlyMap<string, MockupSpecPage>,
): MockupSpecPage {
  let root = page;
  const seen = new Set([page.id]);
  for (
    let parent = page.parent ? byId.get(page.parent) : undefined;
    parent && !seen.has(parent.id);
    parent = parent.parent ? byId.get(parent.parent) : undefined
  ) {
    seen.add(parent.id);
    root = parent;
  }
  return root;
}

/** The title of the spec category `page` sits in, none when it names no known one. */
function categoryTitle(
  spec: MockupSpec,
  page: MockupSpecPage,
): string | undefined {
  return spec.categories?.find((category) => category.id === page.category)
    ?.title;
}

/** The menu section a screen is under: its module, the Settings for a settings page or an extended one, or the app's category. */
function sectionTitle(
  spec: MockupSpec,
  root: MockupSpecPage,
  group: Pick<DraftGroup, "kind" | "title">,
  isSettings: boolean,
): string {
  if (group.kind !== "app") return group.title;
  if (isSettings) return SETTINGS_SECTION;
  return categoryTitle(spec, root) ?? group.title;
}

/** The titles of `page`'s parents, outermost first. */
function parentTitles(
  page: MockupSpecPage,
  byId: ReadonlyMap<string, MockupSpecPage>,
): string[] {
  const titles: string[] = [];
  const seen = new Set<string>();
  for (
    let parent = page.parent && byId.get(page.parent);
    parent && !seen.has(parent.id);
    parent = parent.parent ? byId.get(parent.parent) : undefined
  ) {
    seen.add(parent.id);
    titles.unshift(parent.title);
  }
  return titles;
}

interface DraftGroup {
  title: string;
  kind: GroupKind;
  pages: MockupSpecPage[];
}

/** Each page of `pages` keyed by id to the id of its outermost parent, itself for a top page. */
function rootsOf(pages: readonly MockupSpecPage[]): Map<string, string> {
  const byId = new Map(pages.map((page) => [page.id, page]));
  return new Map(pages.map((page) => [page.id, rootPage(page, byId).id]));
}

/**
 * `tops` in order, each followed by the pages under it in `pages` order. A
 * page in `placed` is left out, and each page taken joins it, so a page a
 * group already holds is never printed twice.
 */
function withSubPages(
  tops: readonly MockupSpecPage[],
  pages: readonly MockupSpecPage[],
  roots: ReadonlyMap<string, string>,
  placed: Set<string>,
): MockupSpecPage[] {
  const taken: MockupSpecPage[] = [];
  for (const page of tops.flatMap((top) => [
    top,
    ...pages.filter(
      (under) => under.id !== top.id && roots.get(under.id) === top.id,
    ),
  ])) {
    if (placed.has(page.id)) continue;
    placed.add(page.id);
    taken.push(page);
  }
  return taken;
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

/** What the PDF prints as one screen: the page the viewer draws, and the spec pages that fill it (several when they extend one target). */
interface Screened {
  page: MockupSpecPage;
  contributors: MockupSpecPage[];
  /** The module of the mockup whose root lists the page; none for a page of the app's menu, or of a module the mockup does not hold, which no other group would print. */
  module?: string;
  /** The page is listed under the dashboard's Settings: it is one of the spec's settings pages, or extends a page of them. */
  isSettings: boolean;
}

/** The pages the viewer draws, one per entry, with where each is listed among the mockup's `modules`. */
function screensOf(
  spec: MockupSpec,
  modules: readonly MockupModule[],
): Screened[] {
  const ids = modules.map((module) => module.id);
  const held = (module: string | undefined): Pick<Screened, "module"> =>
    module !== undefined && ids.includes(module) ? { module } : {};
  return placePages(ids, spec.pages).map((entry): Screened => {
    const page = leadOf(entry);
    if (entry.kind === "page") {
      return {
        page,
        contributors: [page],
        isSettings: entry.place.kind === "settings",
        ...(entry.place.kind === "module" && held(entry.place.module)),
      };
    }
    return {
      page,
      contributors: entry.pages,
      isSettings: entry.menu === "settings",
      ...held(menuModule(entry.menu)),
    };
  });
}

/** What starts an i18n key in a registered title: the browser resolves such a key, the server holds no translation of one. */
const I18N_KEY_PREFIX = "$";

/**
 * The name the PDF prints for a module: its title, as the registry holds it,
 * unless that is an i18n key, which the PDF cannot translate and would print
 * as `$modules.store.catalog.saas.title`. Then it is the module's id.
 */
function printedTitle(module: MockupModule): string {
  return module.title.startsWith(I18N_KEY_PREFIX) ? module.id : module.title;
}

/**
 * The menu groups of `spec`, in contents order: the app's own pages first,
 * then each of the mockup's modules in its order, each page followed by its
 * sub-pages.
 * A module's pages are those added to it and those that extend one of its
 * pages; a sub-page a module holds prints there, not under its parent.
 */
function draftGroups(
  spec: MockupSpec,
  installed: readonly MockupModule[],
  screened: readonly Screened[],
): DraftGroup[] {
  const pages = screened.map((entry) => entry.page);
  const roots = rootsOf(pages);
  const tops = (module: string | undefined): MockupSpecPage[] => {
    const own = screened.filter((entry) => entry.module === module);
    const ids = new Set(own.map((entry) => entry.page.id));
    return own
      .map((entry) => entry.page)
      .filter((page) => page.parent === undefined || !ids.has(page.parent));
  };
  const listed = installed.map((module) => ({
    module,
    tops: tops(module.id),
  }));
  const placed = new Set(
    listed.flatMap((entry) => entry.tops.map((page) => page.id)),
  );
  const app: DraftGroup = {
    title: APP_GROUP,
    kind: "app",
    pages: withSubPages(
      menuOrder(tops(undefined), spec.categories ?? []),
      pages,
      roots,
      placed,
    ),
  };
  for (const entry of listed)
    for (const page of entry.tops) placed.delete(page.id);
  const modules = listed.map(({ module, tops: moduleTops }): DraftGroup => ({
    title: printedTitle(module),
    kind: module.kind,
    pages: withSubPages(moduleTops, pages, roots, placed),
  }));
  return [app, ...modules].filter((group) => group.pages.length > 0);
}

function refuseUnknownPages(
  groups: readonly DraftGroup[],
  asked: readonly string[] | undefined,
): PlanRefusal | undefined {
  if (asked === undefined) return undefined;
  const known = groups.flatMap((group) => group.pages.map((page) => page.id));
  const ids = asked.filter((id) => !known.includes(id));
  return ids.length ? { kind: "unknown_pages", ids, known } : undefined;
}

function schemaOf(spec: MockupSpec): ExportEntity[] {
  return Object.entries(spec.entities ?? {}).map(([name, entity]) => ({
    name,
    tenantScoped: entity.tenantScoped === true,
    fields: Object.entries(entity.fields).map(([field, type]) => ({
      name: field,
      type: type.type,
      ...(type.type === "ref" && { to: type.to }),
    })),
  }));
}

function tenantOf(
  spec: MockupSpec,
  modules: readonly MockupModule[],
  id: string | undefined,
): { ok: true; tenant?: ExportPlan["tenant"] } | PlanRefusal {
  const tenancy = hasTenancy(modules);
  if (id !== undefined && !tenancy) return { kind: "no_saas" };
  if (!tenancy) return { ok: true };
  const tenants = spec.fixtures?.tenants ?? [];
  if (id === undefined) {
    const first = tenants[0];
    return first
      ? { ok: true, tenant: { id: first.id, name: first.name } }
      : { ok: true };
  }
  const found = tenants.find((tenant) => tenant.id === id);
  if (!found)
    return {
      kind: "unknown_tenant",
      id,
      known: tenants.map((tenant) => tenant.id),
    };
  return { ok: true, tenant: { id: found.id, name: found.name } };
}

/**
 * What the PDF of `spec` prints, in order: the cover and its contents, one
 * screen per page grouped by module (the app's own pages, then each of the
 * mockup's modules in its order, each group's pages in menu order, a page a group already
 * holds left out of the others), then the data model
 * when asked and the spec has entities. `notes` are the mockup's
 * annotations; only the open ones print, and only when asked. `modules` are
 * the mockup's modules as the viewer draws them: see `moduleStates`.
 */
export function planExport(
  spec: MockupSpec,
  notes: readonly AnnotationInSpec[],
  options: ExportOptions,
  now: Date,
  modules: readonly MockupModule[],
): PlanResult {
  const tenant = tenantOf(spec, modules, options.saasTenant);
  if (!("ok" in tenant)) return { ok: false, refusal: tenant };
  const screened = screensOf(spec, modules);
  const drafts = draftGroups(spec, modules, screened);
  const unknown = refuseUnknownPages(drafts, options.pages);
  if (unknown) return { ok: false, refusal: unknown };
  const asked = options.pages && new Set(options.pages);
  const byId = new Map(spec.pages.map((page) => [page.id, page]));
  const contributors = new Map(
    screened.map((entry) => [entry.page.id, entry.contributors]),
  );
  const settings = new Set(
    screened.flatMap((entry) => (entry.isSettings ? [entry.page.id] : [])),
  );
  const groups = drafts
    .map((draft) => ({
      ...draft,
      pages: draft.pages.filter((page) => !asked || asked.has(page.id)),
    }))
    .filter((draft) => draft.pages.length > 0)
    .map((draft, index): ExportGroup => ({
      number: index + 1,
      title: draft.title,
      kind: draft.kind,
      screens: draft.pages.map((page, at) => ({
        number: `${index + 1}.${at + 1}`,
        pageId: page.id,
        title: page.title,
        path: [
          sectionTitle(
            spec,
            rootPage(page, byId),
            draft,
            settings.has(page.id),
          ),
          ...parentTitles(page, byId),
          page.title,
        ],
        mode: [
          {
            app: "App page",
            custom: "Custom module",
            catalog: "Catalog module",
          }[draft.kind],
          page.custom === true ? "custom page" : "fixtures",
          ...(tenant.tenant ? [`SaaS mode: ${tenant.tenant.name}`] : []),
        ],
        blocks: blockList(contributors.get(page.id) ?? [page]),
        notes: options.annotations
          ? notes.flatMap((note, at) =>
              (contributors.get(page.id) ?? [page]).some(
                (own) => own.id === note.page,
              ) && note.status === "open"
                ? [{ number: at + 1, text: note.text }]
                : [],
            )
          : [],
      })),
    }));
  if (groups.length === 0) return { ok: false, refusal: { kind: "no_pages" } };
  const schema = schemaOf(spec);
  return {
    ok: true,
    plan: {
      title: spec.title ?? "Mockup",
      date: DATE_FORMAT.format(now),
      counts: {
        pages: groups.reduce((sum, group) => sum + group.screens.length, 0),
        modules: spec.modules?.length ?? 0,
        entities: schema.length,
      },
      groups,
      ...(tenant.tenant && { tenant: tenant.tenant }),
      ...(options.includeSchema && schema.length > 0 && { schema }),
    },
  };
}

/** The screens of `plan`, in print order. */
export function planScreens(plan: ExportPlan): ExportScreen[] {
  return plan.groups.flatMap((group) => group.screens);
}

/** Every page and category title `plan` prints. */
function printedTitles(plan: ExportPlan): string[] {
  return planScreens(plan).flatMap((screen) => [screen.title, ...screen.path]);
}

/** The titles of `plan` that are i18n keys, each once: the server holds no translation of one. */
export function planTitleKeys(plan: ExportPlan): string[] {
  return [...new Set(printedTitles(plan))].filter((title) =>
    title.startsWith(I18N_KEY_PREFIX),
  );
}

/** `plan` with each page and category title `words` translates printed as that translation, any other as written. */
export function translatedPlan(
  plan: ExportPlan,
  words: ReadonlyMap<string, string>,
): ExportPlan {
  const read = (title: string): string => words.get(title) ?? title;
  return {
    ...plan,
    groups: plan.groups.map((group) => ({
      ...group,
      screens: group.screens.map((screen) => ({
        ...screen,
        title: read(screen.title),
        path: screen.path.map(read),
      })),
    })),
  };
}

/** One line saying why `refusal` stops an export. */
export function describeRefusal(refusal: PlanRefusal): string {
  switch (refusal.kind) {
    case "unknown_pages":
      return `No page of the mockup has the id ${refusal.ids.map((id) => `"${id}"`).join(", ")}. Its pages: ${refusal.known.join(", ") || "none"}.`;
    case "no_saas":
      return 'saasTenant draws a page in SaaS mode, which a mockup has once a module that provides tenancy, such as "saas", is installed in the project.';
    case "unknown_tenant":
      return `No tenant of the spec's fixtures.tenants has the id "${refusal.id}". Its tenants: ${refusal.known.join(", ") || "none"}.`;
    case "no_pages":
      return "The mockup has no page to export.";
  }
}
