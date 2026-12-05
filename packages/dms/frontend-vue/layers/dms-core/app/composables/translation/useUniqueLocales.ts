interface LocaleDefinition {
  code: string;
  name?: string;
}

/**
 * `name` as a language picker lists it: its first letter upper-cased in the
 * language itself. `Intl.DisplayNames` writes "français" in lower case, as
 * French prose does, where "English" starts upper-cased; a picker lists
 * both as names.
 */
function pickerName<T extends LocaleDefinition>(lang: T): T {
  if (!lang.name) return lang;
  const first = lang.name.charAt(0);
  return {
    ...lang,
    name: `${first.toLocaleUpperCase(lang.code)}${lang.name.slice(first.length)}`,
  };
}

export const useUniqueLocales = () => {
  const { locales } = useI18n();

  const uniqueLocales = computed(() => {
    const seen = new Set<string>();
    return locales.value
      .filter((lang: LocaleDefinition) => {
        if (seen.has(lang.code)) return false;
        seen.add(lang.code);
        return true;
      })
      .map(pickerName);
  });

  return { uniqueLocales };
};
