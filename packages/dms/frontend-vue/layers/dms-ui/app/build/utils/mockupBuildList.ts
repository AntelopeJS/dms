import type { BuildPlan, BuildPlanPage } from "./mockupBuildPlan";
import type { MockupBuildPage, MockupBuildRun } from "./mockupBuildRun";

/** The groups the build page lists the pages in, before a build then during one, each in the order it shows them. */
const PLAN_GROUPS = [
  "toUpdate",
  "toCreate",
  "toSync",
  "untouched",
] as const satisfies readonly (keyof BuildPlan)[];
const RUN_GROUPS = ["failed", "inProgress", "waiting", "built"] as const;

type RunGroup = (typeof RUN_GROUPS)[number];
export type BuildGroup = (typeof PLAN_GROUPS)[number] | RunGroup;

/** A page of the list. */
export interface BuildListPage {
  id: string;
  title: string;
  /** What a build does to it; none once the mockup no longer holds it. */
  plan?: BuildPlanPage;
  /** How far it is in the build, while there is one. */
  run?: MockupBuildPage;
}

/** The pages of one group: never empty. */
export interface BuildListGroup {
  group: BuildGroup;
  pages: BuildListPage[];
}

const GROUP_OF_STATE: Readonly<Record<MockupBuildPage["state"], RunGroup>> = {
  waiting: "waiting",
  building: "inProgress",
  checking: "inProgress",
  built: "built",
  failed: "failed",
};

/** The pages a build handles by what it does with them, or, while there is a build, its own pages by how far each is. */
export function buildListOf(
  plan: BuildPlan,
  run: MockupBuildRun | null | undefined,
): BuildListGroup[] {
  const groups: BuildListGroup[] = run
    ? runGroups(plan, run)
    : PLAN_GROUPS.map((group) => ({
        group,
        pages: plan[group].map((page) => ({
          id: page.id,
          title: page.title,
          plan: page,
        })),
      }));
  return groups.filter(({ pages }) => pages.length > 0);
}

function runGroups(plan: BuildPlan, run: MockupBuildRun): BuildListGroup[] {
  const planned = new Map(
    PLAN_GROUPS.flatMap((group) => plan[group]).map((page) => [page.id, page]),
  );
  return RUN_GROUPS.map((group) => ({
    group,
    pages: run.pages
      .filter(({ state }) => GROUP_OF_STATE[state] === group)
      .map((page) => ({
        id: page.id,
        title: page.title,
        plan: planned.get(page.id),
        run: page,
      })),
  }));
}

/** The page the agent works on: of those building or checking, the one it reported last. */
export function pageInProgress(
  run: MockupBuildRun | null | undefined,
): string | undefined {
  return run?.pages
    .filter(({ state }) => GROUP_OF_STATE[state] === "inProgress")
    .sort((left, right) => right.at.localeCompare(left.at))[0]?.id;
}

/** Whether `page` shows beside the app's page: the build updates one, or would once it is synced, and has not built it yet. */
export function showsBuiltPage({ plan, run }: BuildListPage): boolean {
  return (
    plan?.build.relation !== undefined &&
    plan.build.status !== "matches" &&
    run?.state !== "built"
  );
}
