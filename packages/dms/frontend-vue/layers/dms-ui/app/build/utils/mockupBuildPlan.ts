import type { MockupModule, MockupPageState } from "./mockup";
import type { MockupAnnotation } from "./mockupAnnotations";
import {
  localBlockLabel,
  type MockupBuiltRelation,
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

/** A block a build adds to a page, changes in it or removes from it. */
export interface BuildPlanBlock {
  kind: "added" | "changed" | "removed";
  /** What the editor calls the block. */
  label: string;
  /** The name of its type, when the label does not say it. */
  type?: string;
  /** Its pointer in `spec.json`; absent on a block removed, which the mockup no longer holds. */
  pointer?: string;
  /** Its id in the built page and its parents', `/`-joined; absent on a block added, which the built page lacks. */
  key?: string;
}

/** What a build changes of a page beside its blocks. */
interface BuildPlanDetail {
  kind: "changed";
  detail: MockupPageDetail;
}

export type BuildPlanChange = BuildPlanBlock | BuildPlanDetail;

/** The one look of each kind of change, in the lists and on the images: no two share an icon, so the colour is never the only sign. */
export const BUILD_CHANGE_LOOK: Readonly<
  Record<
    BuildPlanChange["kind"],
    { icon: string; text: string; badge: string; outline: string }
  >
> = {
  added: {
    icon: "i-ph-plus-bold",
    text: "text-success",
    badge: "bg-success text-inverted",
    outline: "border-success",
  },
  changed: {
    icon: "i-ph-pencil-simple-fill",
    text: "text-info",
    badge: "bg-info text-inverted",
    outline: "border-info",
  },
  removed: {
    icon: "i-ph-minus-bold",
    text: "text-error",
    badge: "bg-error text-inverted",
    outline: "border-error",
  },
};

/** What a build does to one page: what it adds first, then what it changes, then what it removes. */
export interface BuildPlanPage {
  id: string;
  title: string;
  build: MockupPageBuild;
  changes: BuildPlanChange[];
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

function blockNames(
  node: MockupSpecNode,
  catalog: ReadonlyMap<string, MockupBlockType>,
): Pick<BuildPlanBlock, "label" | "type"> {
  const label = nodeLabel(node, catalog);
  const type = blockName(node, catalog);
  return type && type !== label ? { label, type } : { label };
}

/** The changes of a page the app does not have: each block at its root, added. */
function creationOf(
  page: MockupPageState,
  { spec, catalog }: PlanSource,
): BuildPlanChange[] {
  const index = spec?.pages.findIndex(({ id }) => id === page.id) ?? -1;
  return (spec?.pages[index]?.tree ?? []).map((node, at) => ({
    kind: "added",
    pointer: `/pages/${index}/tree/${at}`,
    ...blockNames(node, catalog),
  }));
}

/** The changes of a page the app has, as the server reads them against its built page. */
function updateOf(
  relation: MockupBuiltRelation,
  { spec, catalog }: PlanSource,
): BuildPlanChange[] {
  const local = (change: "added" | "changed"): BuildPlanBlock[] =>
    relation.localBlocks
      .filter((block) => block.change === change)
      .map((block) => {
        const node = spec && nodeAt(spec, block.pointer);
        return {
          kind: change,
          pointer: block.pointer,
          ...(block.key !== undefined && { key: block.key }),
          ...(node
            ? blockNames(node, catalog)
            : { label: localBlockLabel(block) }),
        };
      });
  const details = (relation.changedDetails ?? []).map(
    (detail): BuildPlanDetail => ({ kind: "changed", detail }),
  );
  const removed = (relation.removedBlocks ?? []).map(
    ({ id, key, type, title }): BuildPlanBlock => ({
      kind: "removed",
      key,
      ...blockNames(
        { id, ...(type && { type }), ...(title && { options: { title } }) },
        catalog,
      ),
    }),
  );
  return [...local("added"), ...details, ...local("changed"), ...removed];
}

function planPage(
  page: MockupPageState,
  build: MockupPageBuild,
  source: PlanSource,
): BuildPlanPage {
  return {
    id: page.id,
    title: page.title,
    build,
    changes: build.relation
      ? updateOf(build.relation, source)
      : creationOf(page, source),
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
export function specPagesOf(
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

/** A comment still open, and the page it is on, none once its block or its page is gone. */
export interface BuildPlanComment {
  id: string;
  text: string;
  page?: { id: string; title: string };
}

export function openCommentsOf(
  annotations: readonly MockupAnnotation[],
  pages: readonly MockupPageState[],
): BuildPlanComment[] {
  const byId = new Map(pages.map(({ id, title }) => [id, { id, title }]));
  return annotations
    .filter(({ status }) => status === "open")
    .map(({ id, text, page }) => ({
      id,
      text,
      page: page === undefined ? undefined : byId.get(page),
    }));
}
