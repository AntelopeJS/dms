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

/** A theme under one Nuxt UI `ui` key, as far as the design system's atom settings add to it. */
interface DesignAtomTheme {
  readonly defaultVariants?: Readonly<Record<string, string | boolean>>;
  readonly compoundVariants?: readonly object[];
}

/**
 * The DMS's own themes of the keys the atom settings touch, with the
 * settings on top: their default variants over the DMS's, and their compound
 * variants after the DMS's, so they apply last.
 */
export function designUi<T extends DesignAtomTheme>(
  dms: Readonly<Record<string, T>>,
  { ui }: DmsDesign,
): Record<string, T | DesignAtomTheme> {
  const themes = new Map<string, T | DesignAtomTheme>();
  for (const [key, added] of Object.entries(ui)) {
    const own: DesignAtomTheme = Object.hasOwn(dms, key) ? dms[key] : {};
    themes.set(key, {
      ...own,
      defaultVariants: { ...own.defaultVariants, ...added.defaultVariants },
      compoundVariants: [
        ...(own.compoundVariants ?? []),
        ...(added.compoundVariants ?? []),
      ],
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
