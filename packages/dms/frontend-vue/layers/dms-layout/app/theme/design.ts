import type {
  DmsBrandingLogo,
  DmsLogoSources,
} from "#dms-core/app/entries/shared/types/app-config";
import type {
  DmsDesign,
  DmsDesignLogo,
} from "#dms-layout/app/build/types/dms-design";

/**
 * Nuxt UI's `ui.colors` for a compiled design: the palette of each role, and
 * each DMS input role with the palette of the role it follows, so that
 * `--ui-color-assistant-*` follows the role a design points `assistant` at.
 */
export function designUiColors({
  uiColors,
  inputRoles,
}: DmsDesign): Record<string, string> {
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

function withDarkFallback({ light, dark }: DmsDesignLogo): DmsLogoSources {
  return { light, dark: dark ?? light };
}

/**
 * `branding.logo` for a compiled design: each slot the design gives replaces
 * the DMS's, and a slot without a dark file draws its light one in dark mode,
 * never the DMS's dark logo. The name a screen reader announces follows a
 * design that gives the sidebar a logo.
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
