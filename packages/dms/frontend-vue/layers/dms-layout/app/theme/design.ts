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
