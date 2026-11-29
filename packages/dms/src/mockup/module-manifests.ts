import { DATABASE_MANIFEST } from "./database-manifest";
import type { MockupCategory, MockupSpecPage } from "./model";
import { SAAS_MANIFEST } from "./saas-manifest";

/** One side of a catalog module's menu: its title, its sub-sections and its pages. */
export interface ModuleSide {
  title: string;
  /** The side's sub-sections, in menu order. */
  categories: MockupCategory[];
  /** Spec pages, fixtures included, as a spec writes them. `category` names one of `categories`; none lists the page at the side's root. */
  pages: MockupSpecPage[];
}

/**
 * What a catalog module brings to a mockup that lists it: its platform side
 * and, for a module that has one, the tenant side SaaS mode draws in its place.
 */
export interface ModuleManifest extends ModuleSide {
  tenant?: ModuleSide;
}

/** Every page of `manifest`, the platform side's then the tenant side's. */
export function manifestPages(manifest: ModuleManifest): MockupSpecPage[] {
  return [...manifest.pages, ...(manifest.tenant?.pages ?? [])];
}

function empty(title: string): ModuleManifest {
  return { title, categories: [], pages: [] };
}

/**
 * The pages each bundled catalog module brings to a mockup that lists it,
 * keyed by catalog id. A page id is `<module>-<page>`, so it never meets an
 * app page's id: a spec page with the same id overrides it.
 */
export const MODULE_MANIFESTS = {
  ai: empty("AI"),
  api: empty("API"),
  automation: empty("Automation"),
  database: DATABASE_MANIFEST,
  lang: empty("Languages"),
  mailing: empty("Mailing"),
  marketing: empty("Marketing"),
  media: empty("Media"),
  saas: SAAS_MANIFEST,
} satisfies Readonly<Record<string, ModuleManifest>>;

/** The manifest of catalog module `id`; none for an id that is no catalog module. */
export function manifestOf(id: string): ModuleManifest | undefined {
  return Object.entries(MODULE_MANIFESTS).find(([key]) => key === id)?.[1];
}
