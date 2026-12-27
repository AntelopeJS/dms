import { isNull, isObject } from "#dms-core/app/utils/type-check";
import type {
  ConfigRecord,
  ConfigValue,
} from "#dms-ui/app/entries/utils/atoms";
import {
  LOGO_TILES,
  type LogoTileKey,
  logoSource,
} from "#dms-ui/app/entries/utils/designLogos";
import type {
  DmsBrandingLogo,
  DmsLogoSources,
} from "#dms-core/app/entries/shared/types/app-config";
import type {
  DmsDesign,
  DmsDesignLogo,
} from "#dms-layout/app/build/types/dms-design";

export type {
  DmsDesign,
  DmsDesignSettings,
} from "#dms-layout/app/build/types/dms-design";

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

/**
 * The DMS's own themes of the keys the atom settings touch, with the
 * settings' default variants over the DMS's.
 */
export function designUi(
  dms: Readonly<Record<string, ConfigRecord>>,
  { ui }: DmsDesign,
): Record<string, ConfigRecord> {
  const themes = new Map<string, ConfigRecord>();
  for (const [key, added] of Object.entries(ui)) {
    const own: ConfigRecord = Object.hasOwn(dms, key) ? dms[key] : {};
    const defaults = recordOf(own.defaultVariants);
    themes.set(key, {
      ...own,
      defaultVariants: { ...defaults, ...added.defaultVariants },
    });
  }
  return Object.fromEntries(themes);
}

type DesignLogoFiles = NonNullable<DmsDesign["brand"]["logo"]>;

/** The files of a design's logos by tile, which the fallback chains read through. */
function logoFile(logo: DesignLogoFiles, key: LogoTileKey): string | undefined {
  const { slot, mode } = LOGO_TILES[key];
  return logo[slot]?.[mode];
}

/** The logo a sidebar slot draws in both schemes: the file of each tile or of the nearest of its fallbacks, none when the design names nothing for the slot. */
function sidebarLogo(
  logo: DesignLogoFiles,
  light: LogoTileKey,
  dark: LogoTileKey,
): DmsLogoSources | undefined {
  const has = (key: LogoTileKey) => logoFile(logo, key) !== undefined;
  const fileOf = (key: LogoTileKey | undefined) => key && logoFile(logo, key);
  const lightFile = fileOf(logoSource(light, has));
  if (lightFile === undefined) {
    return undefined;
  }
  return { light: lightFile, dark: fileOf(logoSource(dark, has)) ?? lightFile };
}

function withDarkFallback({ light, dark }: DmsDesignLogo): DmsLogoSources {
  return { light, dark: dark ?? light };
}

/**
 * The branding logos of a design over the DMS's: the full logo the design
 * names, else the DMS's; the folded sidebar's logo the design names, else the
 * full logo the design names, else the DMS's. The dark logo of each falls back
 * along the chains of `LOGO_TILES`, which the Design system mode draws too.
 */
export function designBrandingLogo(
  { name, logo }: DmsDesign["brand"],
  dms: DmsBrandingLogo,
): DmsBrandingLogo {
  if (!logo) {
    return dms;
  }
  const branding: DmsBrandingLogo = {
    ...dms,
    default: sidebarLogo(logo, "default.light", "default.dark") ?? dms.default,
    collapsed:
      sidebarLogo(logo, "collapsed.light", "collapsed.dark") ?? dms.collapsed,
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
