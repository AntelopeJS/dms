import { createHash } from "node:crypto";
import type {
  CategorySummary,
  PageStructure,
} from "@antelopejs/interface-dms-builder";
import { type MockupCategory, pageIdSchema } from "./model";

/** The built-in section the mockup's default section stands for, in the app and in each module. */
const DEFAULT_SECTION_ID = "pages";
const FALLBACK_CATEGORY_ID = "section";
const HASH_LENGTH = 6;
const MAX_SLUG_LENGTH = 64 - HASH_LENGTH - 1;

/**
 * A category id as a mockup spec takes it, from a builder category id: the id
 * itself when a spec takes it, else its slug and a hash of the id, so two
 * sections whose ids slug alike stay two.
 */
function categoryIdOf(id: string): string {
  if (pageIdSchema.safeParse(id).success) return id;
  const slug = id
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, MAX_SLUG_LENGTH);
  const stem = pageIdSchema.safeParse(slug).success
    ? slug
    : FALLBACK_CATEGORY_ID;
  const hash = createHash("sha256").update(id).digest("hex");
  return `${stem}-${hash.slice(0, HASH_LENGTH)}`;
}

/**
 * The mockup category of the live page's sidebar section, none for the
 * default Pages section, which a mockup draws for a page without category.
 */
export function sectionCategory(
  structure: PageStructure,
  categories: readonly CategorySummary[],
): MockupCategory | undefined {
  const ref = structure.page.section;
  if (ref === undefined) return undefined;
  const section = categories.find((category) => category.ref === ref);
  const id = ref.split(".").at(-1) ?? ref;
  if (!section || id === DEFAULT_SECTION_ID) return undefined;
  const category: MockupCategory = {
    id: categoryIdOf(id),
    title: section.displayName,
  };
  if (section.icon !== undefined) category.icon = section.icon;
  if (section.placement !== undefined) category.placement = section.placement;
  return category;
}
