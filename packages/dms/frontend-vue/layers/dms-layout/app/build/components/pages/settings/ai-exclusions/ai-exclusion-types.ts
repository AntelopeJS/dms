import { pageRoutePath } from "#dms-core/app/utils/pageRoutes";

/** The page API (`packages/dms/src/pages/settings/ai-exclusions/page.ts`). */
export const AI_EXCLUSIONS_API_PATH = pageRoutePath(
  "/settings/workspace/ai-exclusions",
);

/** One field of a data route in the checklist. */
export interface ChecklistField {
  field: string;
  /** A translation key when it starts with `$`. */
  header: string;
  isExcluded: boolean;
  /** Its code marks it `ai: false`: hidden everywhere, not editable here. */
  isHiddenInCode: boolean;
  /** A table the user can see lists it: else it is excluded, and stale. */
  isShown: boolean;
}

/** A table the editor offers, named as its page shows it. */
export interface PickableTable {
  id: string;
  title: string;
  position?: number;
  route: string;
}

/** The pages and tables the editor offers, and each route's fields. */
export interface AiExclusionCandidates {
  pages: Array<{ path: string; title: string; tables: PickableTable[] }>;
  routes: Array<{ route: string; fields: ChecklistField[] }>;
}
