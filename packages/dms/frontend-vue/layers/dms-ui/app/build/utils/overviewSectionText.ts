import type { OverviewSectionTitle } from "./mockupOverviewSections";

interface SectionWords {
  t: (key: string) => string;
  processI18n: (text: string) => string;
}

/** The title of a row of the Overview, in the reader's language. */
export function overviewSectionText(
  { module, isSettings, category }: OverviewSectionTitle,
  { t, processI18n }: SectionWords,
): string {
  if (module) return processI18n(module.title);
  if (isSettings) return t("dms.mockup.overview_settings");
  return category
    ? processI18n(category.title)
    : t("dms.mockup.section_default");
}
