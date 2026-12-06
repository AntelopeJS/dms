import { extensionMenu } from "./extensions";
import { isCatalogModule } from "./modules";
import { settingsSectionOf } from "./settings-sections";
import type {
  MockupExtensionMenu,
  MockupPagePlace,
  MockupSpecModule,
  MockupSpecPage,
} from "./model";

/** What the viewer draws for a spec page that stands alone, with where it lives. */
export interface PlacedPage<Page extends MockupSpecPage> {
  kind: "page";
  page: Page;
  place: MockupPagePlace;
}

/**
 * What the viewer draws once for the spec pages that extend one target: the
 * target's page, with the blocks of each of `pages` injected, in spec order.
 * The first of `pages` leads: its id, title and header are the page's.
 */
export interface PlacedExtension<Page extends MockupSpecPage> {
  kind: "extension";
  target: string;
  menu: MockupExtensionMenu;
  pages: [Page, ...Page[]];
}

export type PlacedEntry<Page extends MockupSpecPage> =
  | PlacedPage<Page>
  | PlacedExtension<Page>;

/**
 * The place of the page `id` that is not the app's menu: its module or the
 * settings, its own or its nearest parent's; none for an app page.
 */
function homeOf(
  id: string,
  pages: ReadonlyMap<string, MockupSpecPage>,
): MockupPagePlace | undefined {
  const seen = new Set<string>();
  for (
    let page = pages.get(id);
    page && !seen.has(page.id);
    page = page.parent === undefined ? undefined : pages.get(page.parent)
  ) {
    if (page.module !== undefined) {
      return { kind: "module", module: page.module };
    }
    if (page.settings !== undefined) {
      const section = settingsSectionOf(page.settings);
      return section === undefined
        ? { kind: "settings" }
        : { kind: "settings", section };
    }
    seen.add(page.id);
  }
  return undefined;
}

/**
 * Where each spec page lives, in the spec's order. A page that names a
 * `module` is at that module's root, and a page with `settings` is under
 * the Settings, in the section it names, and so is each of their sub-pages. The
 * pages that extend one target become one entry, at the place of the first of
 * them. Any other page is in the app's menu.
 */
export function placePages<Page extends MockupSpecPage>(
  modules: readonly MockupSpecModule[],
  pages: readonly Page[],
): PlacedEntry<Page>[] {
  const moduleIds = new Set(
    modules.map((entry) => (isCatalogModule(entry) ? entry : entry.id)),
  );
  const byId = new Map(pages.map((page) => [page.id, page]));
  const extensions = new Map<string, PlacedExtension<Page>>();
  const entries: PlacedEntry<Page>[] = [];
  for (const page of pages) {
    if (page.extends === undefined) {
      entries.push({
        kind: "page",
        page,
        place: homeOf(page.id, byId) ?? { kind: "app" },
      });
      continue;
    }
    const known = extensions.get(page.extends);
    if (known) {
      known.pages.push(page);
      continue;
    }
    const entry: PlacedExtension<Page> = {
      kind: "extension",
      target: page.extends,
      menu: extensionMenu(page.extends, moduleIds),
      pages: [page],
    };
    extensions.set(page.extends, entry);
    entries.push(entry);
  }
  return entries;
}

/**
 * `pages` with each `parent` that names a page merged into an extension's
 * lead named by the lead: the viewer draws the target once, as the lead, so
 * a sub-page hangs from it.
 */
export function parentsAtLeads<Page extends MockupSpecPage>(
  pages: readonly Page[],
): Page[] {
  const leads = new Map<string, string>();
  for (const page of pages) {
    if (page.extends !== undefined && !leads.has(page.extends)) {
      leads.set(page.extends, page.id);
    }
  }
  const leadIds = new Map(
    pages.flatMap((page) => {
      const lead =
        page.extends === undefined ? undefined : leads.get(page.extends);
      return lead === undefined ? [] : [[page.id, lead] as const];
    }),
  );
  return pages.map((page) => {
    const lead =
      page.parent === undefined ? undefined : leadIds.get(page.parent);
    return lead === undefined ? page : { ...page, parent: lead };
  });
}

/** The place of the page an entry draws. */
export function placeOf(entry: PlacedEntry<MockupSpecPage>): MockupPagePlace {
  return entry.kind === "page"
    ? entry.place
    : { kind: "extension", target: entry.target, menu: entry.menu };
}

/** The spec page that stands for an entry: the page itself, or the first page that extends the target. */
export function leadOf<Page extends MockupSpecPage>(
  entry: PlacedEntry<Page>,
): Page {
  return entry.kind === "page" ? entry.page : entry.pages[0];
}
