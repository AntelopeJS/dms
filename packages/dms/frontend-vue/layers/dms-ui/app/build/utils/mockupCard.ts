import { isDashboardPath, type MockupSummary } from "./mockup";
import type { MockupRelatedPage } from "./mockupBuilt";
import { MOCKUP_PAGE_ID_PATTERN } from "./mockupSpec";

/** The names no mockup can take: the mockup API answers some on its own routes, and `new` is the Studio's page that creates one. */
export const MOCKUP_RESERVED_NAMES: readonly string[] = [
  "schema",
  "example",
  "new",
];

/** How far a mockup has come, as its badge says it. */
export type MockupStage =
  | { kind: "draft" }
  | { kind: "partial"; built: number; total: number }
  | { kind: "built" }
  | { kind: "out-of-sync" };

/** The look of a stage's badge: its text key under `dms.mockup` and its colour. */
export interface MockupStageBadge {
  key: string;
  color: "neutral" | "info" | "success" | "warning";
  params?: { built: number; total: number };
}

/**
 * Where a mockup stands: a draft, built into only some of its pages, built
 * into all of them, or built and changed since. A built page that changed
 * since the page of the mockup that copies or extends it read it outranks
 * the count, as the build no longer matches the mockup.
 */
export function stageOf(mockup: MockupSummary): MockupStage {
  if (mockup.status === "draft") return { kind: "draft" };
  if (mockup.relatedPages.some((page) => page.built.builtChanged)) {
    return { kind: "out-of-sync" };
  }
  const built = mockup.builtPages.length;
  return built < mockup.pages
    ? { kind: "partial", built, total: mockup.pages }
    : { kind: "built" };
}

/** The badge a stage is drawn with. */
export function badgeOf(stage: MockupStage): MockupStageBadge {
  switch (stage.kind) {
    case "draft":
      return { key: "status_draft", color: "neutral" };
    case "partial":
      return {
        key: "status_progress",
        color: "info",
        params: { built: stage.built, total: stage.total },
      };
    case "built":
      return { key: "status_built", color: "success" };
    case "out-of-sync":
      return { key: "status_out_of_sync", color: "warning" };
  }
}

/** A row of a card's page list: a page the build made, a page of the mockup related to a built page, or both. */
export interface MockupPageRow {
  key: string;
  title: string;
  /** The built page's dashboard path, which the row links to; absent for a route with a parameter. */
  path?: string;
  /** The page of the mockup that copies or extends it: Sync from build shows on it. */
  related?: MockupRelatedPage;
}

/** The built page `related` stands against, as a path the card links to: none for a route with a parameter. */
function builtPathOf(related: MockupRelatedPage): string | undefined {
  const { ref } = related.built;
  return ref !== undefined && isDashboardPath(ref) && !ref.includes("/:")
    ? ref
    : undefined;
}

/**
 * What a card lists of the pages: each page a built mockup made, joined to
 * the page of the mockup that copies or extends it, then each other related
 * page, in spec order.
 */
export function pageRowsOf(mockup: MockupSummary): MockupPageRow[] {
  const related = mockup.relatedPages.map((page) => ({
    page,
    path: builtPathOf(page),
  }));
  const built = mockup.status === "built" ? mockup.builtPages : [];
  const builtRows = built.map(({ path, title }) => ({
    key: path,
    title,
    path,
    related: related.find((entry) => entry.path === path)?.page,
  }));
  const joined = new Set(builtRows.flatMap((row) => row.related ?? []));
  return [
    ...builtRows,
    ...related
      .filter(({ page }) => !joined.has(page))
      .map(({ page, path }) => ({
        key: `page:${page.id}`,
        title: page.title,
        ...(path !== undefined && { path }),
        related: page,
      })),
  ];
}

/** Whether `name` can be a mockup's folder: a slug the mockup API takes. */
export function isMockupName(name: string): boolean {
  return (
    MOCKUP_PAGE_ID_PATTERN.test(name) && !MOCKUP_RESERVED_NAMES.includes(name)
  );
}
