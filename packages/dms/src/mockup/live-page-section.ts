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

/** The id a builder category ref ends with, its own in the category that holds it. */
function ownIdOf(ref: string): string {
  return ref.split(".").at(-1) ?? ref;
}

/**
 * A category id as a mockup spec takes it, from a builder category id: the id
 * itself when a spec takes it, else its slug and a hash of `source`, so two
 * sections whose ids slug alike stay two. `source` is the section's ref, not
 * its id, when several sections have that id.
 */
function categoryIdOf(id: string, source: string): string {
  if (source === id && pageIdSchema.safeParse(id).success) return id;
  const slug = id
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, MAX_SLUG_LENGTH);
  const stem = pageIdSchema.safeParse(slug).success
    ? slug
    : FALLBACK_CATEGORY_ID;
  const hash = createHash("sha256").update(source).digest("hex");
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
  const id = ownIdOf(ref);
  if (!section || id === DEFAULT_SECTION_ID) return undefined;
  const isShared = categories.some(
    (other) => other.section && other.ref !== ref && ownIdOf(other.ref) === id,
  );
  const category: MockupCategory = {
    id: categoryIdOf(id, isShared ? ref : id),
    title: section.displayName,
  };
  if (section.icon !== undefined) category.icon = section.icon;
  if (section.placement !== undefined) category.placement = section.placement;
  return category;
}
