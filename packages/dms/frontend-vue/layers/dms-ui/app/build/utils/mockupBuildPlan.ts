import type { MockupModule, MockupPageState } from "./mockup";
import type { MockupAnnotation } from "./mockupAnnotations";
import {
  localBlockLabel,
  type MockupBuiltStatus,
  type MockupPageBuild,
  type MockupPageDetail,
} from "./mockupBuilt";
import type { MockupBlockType } from "./mockupCatalog";
import type { MockupEntityState } from "./mockupEntities";
import { moduleOfPage } from "./mockupModuleNavigation";
import { blockName, nodeLabel } from "./mockupOutline";
import {
  nodeAt,
  type MockupSpecDocument,
  type MockupSpecNode,
} from "./mockupSpec";

/** What a build does to one page, its blocks by the names the editor gives them. */
export interface BuildPlanPage {
  id: string;
  title: string;
  build: MockupPageBuild;
  added: string[];
  changed: string[];
  removed: string[];
  /** What the build changes of the page beside its blocks. */
  details: MockupPageDetail[];
}

/** The pages of a mockup by what a build does with them, each group in the mockup's order. */
export interface BuildPlan {
  toCreate: BuildPlanPage[];
  /** The pages it updates, one whose built page cannot be read included. */
  toUpdate: BuildPlanPage[];
  /** The pages that changed in the app since the mockup read them: a build would lose that change, so they are synced first. */
  toSync: BuildPlanPage[];
  /** The pages that match their built page. */
  untouched: BuildPlanPage[];
}

const GROUP_OF: Readonly<Record<MockupBuiltStatus, keyof BuildPlan>> = {
  to_create: "toCreate",
  edited_locally: "toUpdate",
  unreachable: "toUpdate",
  built_changed: "toSync",
  both_changed: "toSync",
  matches: "untouched",
};

interface PlanSource {
  pages: readonly MockupPageState[];
  /** The build status of each page a build handles, by id. */
  builds: ReadonlyMap<string, MockupPageBuild>;
  spec: MockupSpecDocument | undefined;
  catalog: ReadonlyMap<string, MockupBlockType>;
}

/** `Promo (KPI card)`: what the editor calls a block, then its type when that says more. */
function blockTitle(
  node: MockupSpecNode,
  catalog: ReadonlyMap<string, MockupBlockType>,
): string {
  const label = nodeLabel(node, catalog);
  const type = blockName(node, catalog);
  return type && type !== label ? `${label} (${type})` : label;
}

function planPage(
  page: MockupPageState,
  build: MockupPageBuild,
  { spec, catalog }: PlanSource,
): BuildPlanPage {
  const { relation } = build;
  const local = (change: "added" | "changed"): string[] =>
    (relation?.localBlocks ?? [])
      .filter((block) => block.change === change)
      .map((block) => {
        const node = spec && nodeAt(spec, block.pointer);
        return node ? blockTitle(node, catalog) : localBlockLabel(block);
      });
  const drawn = spec?.pages.find(({ id }) => id === page.id)?.tree ?? [];
  return {
    id: page.id,
    title: page.title,
    build,
    added: relation
      ? local("added")
      : drawn.map((node) => blockTitle(node, catalog)),
    changed: local("changed"),
    removed: (relation?.removedBlocks ?? []).map(({ id, type, title }) =>
      blockTitle(
        { id, ...(type && { type }), ...(title && { options: { title } }) },
        catalog,
      ),
    ),
    details: relation?.changedDetails ?? [],
  };
}

/** What a build of the mockup does with each page it handles. */
export function buildPlanOf(source: PlanSource): BuildPlan {
  const plan: BuildPlan = {
    toCreate: [],
    toUpdate: [],
    toSync: [],
    untouched: [],
  };
  for (const page of source.pages) {
    const build = source.builds.get(page.id);
    if (build) {
      plan[GROUP_OF[build.status]].push(planPage(page, build, source));
    }
  }
  return plan;
}

/** The ids of the spec pages the page `page` of the viewer stands for: its own, or those of every page that extends the same built page. */
function specPagesOf(
  page: MockupPageState,
  spec: MockupSpecDocument | undefined,
): string[] {
  const { place } = page;
  if (place.kind !== "extension") return [page.id];
  return (spec?.pages ?? [])
    .filter((entry) => entry.extends === place.target)
    .map(({ id }) => id);
}

/** The data models the pages `pages` read, and those these point to, in the spec's order. */
export function modelsOf(
  entities: readonly MockupEntityState[],
  pages: readonly MockupPageState[],
  spec: MockupSpecDocument | undefined,
): MockupEntityState[] {
  const ids = new Set(pages.flatMap((page) => specPagesOf(page, spec)));
  const byName = new Map(entities.map((entity) => [entity.name, entity]));
  const read = new Set<string>();
  const visit = (name: string): void => {
    if (read.has(name)) return;
    read.add(name);
    for (const { to } of byName.get(name)?.fields ?? []) {
      if (to !== undefined) visit(to);
    }
  };
  for (const { name, pages: readers } of entities) {
    if (readers.some((id) => ids.has(id))) visit(name);
  }
  return entities.filter(({ name }) => read.has(name));
}

/** The modules a build of `pages` adds to the app: each catalog module the project does not run, and each module of the mockup's own one of the pages is in. */
export function modulesToAdd(
  modules: readonly MockupModule[],
  pages: readonly MockupPageState[],
): MockupModule[] {
  const entered = new Set(pages.map(moduleOfPage));
  return modules.filter(
    (module) =>
      !module.installed &&
      (module.kind === "catalog" || entered.has(module.id)),
  );
}

/** A comment still open, and the title of the page it is on, none once its block or its page is gone. */
export interface BuildPlanComment {
  id: string;
  text: string;
  page?: string;
}

export function openCommentsOf(
  annotations: readonly MockupAnnotation[],
  pages: readonly MockupPageState[],
): BuildPlanComment[] {
  const titles = new Map(pages.map(({ id, title }) => [id, title]));
  return annotations
    .filter(({ status }) => status === "open")
    .map(({ id, text, page }) => ({
      id,
      text,
      page: page === undefined ? undefined : titles.get(page),
    }));
}
