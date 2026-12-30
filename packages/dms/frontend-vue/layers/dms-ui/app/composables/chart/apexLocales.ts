import type { ApexOptions } from "apexcharts";

interface ApexGlobal {
  Apex?: Pick<ApexOptions, "chart">;
}

type LocaleData = typeof import("apexcharts/dist/locales/en.json");
type LocaleModule = LocaleData & { default?: LocaleData };
type LocaleLoader = () => Promise<LocaleModule>;

type LocaleKey = "en" | "fr";

const APEX_LOCALE_LOADERS: Record<LocaleKey, LocaleLoader> = {
  en: () => import("apexcharts/dist/locales/en.json"),
  fr: () => import("apexcharts/dist/locales/fr.json"),
};

const APEX_LOCALE_FALLBACK: LocaleKey = "en";
const loadedLocales = new Set<LocaleKey>();

function resolveLocaleKey(locale: string): LocaleKey {
  const short = locale.split("-")[0]?.toLowerCase();
  if (short === "en" || short === "fr") return short;
  return APEX_LOCALE_FALLBACK;
}

export async function ensureApexLocale(locale: string): Promise<void> {
  if (typeof window === "undefined") return;
  const key = resolveLocaleKey(locale);
  const apexGlobal: Window & ApexGlobal = window;
  apexGlobal.Apex = apexGlobal.Apex || {};
  apexGlobal.Apex.chart = apexGlobal.Apex.chart || {};

  if (!loadedLocales.has(key)) {
    try {
      const mod = await APEX_LOCALE_LOADERS[key]();
      const locales = apexGlobal.Apex.chart.locales || [];
      const localeData = mod.default ?? mod;
      apexGlobal.Apex.chart.locales = [...locales, localeData];
      loadedLocales.add(key);
    } catch (err) {
      console.warn(`[dms] Failed to load ApexCharts locale "${key}":`, err);
      return;
    }
  }

  apexGlobal.Apex.chart.defaultLocale = key;
}
