import type {
  CategorySummary,
  PageStructure,
} from "@antelopejs/interface-dms-builder";
import { type MockupCategory, pageIdSchema } from "./model";

/** The built-in section the mockup's default section stands for, in the app and in each module. */
const DEFAULT_SECTION_ID = "pages";
const FALLBACK_CATEGORY_ID = "section";

/** A category id as a mockup spec takes it, from a builder category id. */
function categoryIdOf(id: string): string {
  const slug = id
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/^-+/, "")
    .slice(0, 64);
  return pageIdSchema.safeParse(slug).success ? slug : FALLBACK_CATEGORY_ID;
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
