import { isNull, isObject } from "#dms-core/app/utils/type-check";
import type {
  ConfigRecord,
  ConfigValue,
} from "#dms-ui/app/entries/utils/atoms";
import type {
  DmsBrandingLogo,
  DmsLogoSources,
} from "#dms-core/app/entries/shared/types/app-config";
import type {
  DmsDesign,
  DmsDesignLogo,
} from "#dms-layout/app/build/types/dms-design";

export type { DmsDesign } from "#dms-layout/app/build/types/dms-design";

export function designUiColors({ uiColors, inputRoles }: DmsDesign) {
  const colors: Record<string, string> = {};
  for (const [role, palette] of Object.entries(uiColors)) {
    if (palette !== undefined) {
      colors[role] = palette;
    }
  }
  for (const [inputRole, role] of Object.entries(inputRoles)) {
    const palette = uiColors[role];
    if (palette !== undefined) {
      colors[inputRole] = palette;
    }
  }
  return colors;
}

const isList = (value: ConfigValue): value is readonly ConfigValue[] =>
  Array.isArray(value);

const recordOf = (value: ConfigValue): ConfigRecord =>
  isObject(value) && !isNull(value) && !isList(value) ? value : {};

const listOf = (value: ConfigValue): readonly ConfigValue[] =>
  isList(value) ? value : [];

/**
 * The DMS's own themes of the keys the atom settings touch, with the
 * settings on top: their default variants over the DMS's, and their compound
 * variants after the DMS's, so they apply last.
 */
export function designUi(
  dms: Readonly<Record<string, ConfigRecord>>,
  { ui }: DmsDesign,
): Record<string, ConfigRecord> {
  const themes = new Map<string, ConfigRecord>();
  for (const [key, added] of Object.entries(ui)) {
    const own: ConfigRecord = Object.hasOwn(dms, key) ? dms[key] : {};
    const defaults = recordOf(own.defaultVariants);
    const compounds = listOf(own.compoundVariants);
    themes.set(key, {
      ...own,
      defaultVariants: { ...defaults, ...added.defaultVariants },
      compoundVariants: [...compounds, ...(added.compoundVariants ?? [])],
    });
  }
  return Object.fromEntries(themes);
}

function withDarkFallback({ light, dark }: DmsDesignLogo): DmsLogoSources {
  return { light, dark: dark ?? light };
}

export function designBrandingLogo(
  { name, logo }: DmsDesign["brand"],
  dms: DmsBrandingLogo,
): DmsBrandingLogo {
  if (!logo) {
    return dms;
  }
  const branding: DmsBrandingLogo = {
    ...dms,
    default: logo.default ? withDarkFallback(logo.default) : dms.default,
    collapsed: logo.collapsed
      ? withDarkFallback(logo.collapsed)
      : dms.collapsed,
  };
  if (logo.favicon) {
    branding.favicon = withDarkFallback(logo.favicon);
  }
  if (logo.email) {
    branding.email = withDarkFallback(logo.email);
  }
  const sidebarAlt = logo.alt ?? name;
  if ((logo.default || logo.collapsed) && sidebarAlt !== undefined) {
    branding.alt = sidebarAlt;
  }
  return branding;
}
