import { readTranslationKey } from "../../../../dms-core/app/composables/translation/useTranslation";

/** Resolves a display string as the dashboard does: an i18n key (`$…`) as its translation, any other text as it is. */
export type ProcessI18n = (text: string) => string;

/**
 * The title of a page as the dashboard shows it: an i18n key (`$…`) as its
 * translation. Any other title, and a key the locale has no text for, which
 * `processI18n` answers with the bare key, is as written, so a title the spec
 * writes, a `$` in it included, reads as it was.
 */
export function displayTitle(title: string, processI18n: ProcessI18n): string {
  const { isKey, key } = readTranslationKey(title);
  const resolved = processI18n(title);
  return isKey && resolved === key ? title : resolved;
}

/**
 * `pages` with each title as {@link displayTitle} gives it. A page the project
 * registers keeps the key it registered its title under (`$saas.billing.title`),
 * which the real dashboard translates where it shows it: the viewer does so in
 * one place, so the explorer, the sidebar, the breadcrumb and every panel
 * read the same text.
 */
export function withDisplayTitles<Page extends { title: string }>(
  pages: readonly Page[],
  processI18n: ProcessI18n,
): Page[] {
  return pages.map((page) => {
    const title = displayTitle(page.title, processI18n);
    return title === page.title ? page : { ...page, title };
  });
}
