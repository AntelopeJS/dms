import { describe, expect, it } from "vitest";
import type { DmsBrandingLogo } from "../layers/dms-core/app/entries/shared/types/app-config";
import appConfig from "../layers/dms-layout/app/app.config";
import {
  type DmsDesign,
  designBrandingLogo,
  designUi,
  designUiColors,
} from "../layers/dms-layout/app/theme/design";

const DMS_ROLES: DmsDesign["uiColors"] = {
  primary: "dms",
  secondary: "violet",
  success: "emerald",
  info: "cyan",
  warning: "amber",
  error: "red",
  neutral: "neutral",
};

const DMS_LOGO: DmsBrandingLogo = {
  alt: "AntelopeJS DMS",
  default: { light: "/dms/light.svg", dark: "/dms/dark.svg" },
  collapsed: { light: "/dms/icon.svg", dark: "/dms/icon.svg" },
  favicon: { light: "/dms/icon.svg", dark: "/dms/icon.svg" },
};

function design(overrides: Partial<DmsDesign> = {}): DmsDesign {
  return {
    uiColors: DMS_ROLES,
    inputRoles: { assistant: "secondary" },
    ui: {},
    brand: {},
    ...overrides,
  };
}

describe("ui.colors from the compiled design", () => {
  it("gives each role the palette the design points it at", () => {
    const colors = designUiColors(
      design({ uiColors: { ...DMS_ROLES, primary: "rose", neutral: "zinc" } }),
    );
    expect(colors).toMatchObject({
      ...DMS_ROLES,
      primary: "rose",
      neutral: "zinc",
    });
  });

  it("gives an input role pointed at secondary the secondary palette, not the primary one", () => {
    const colors = designUiColors(
      design({
        uiColors: { ...DMS_ROLES, primary: "rose", secondary: "teal" },
        inputRoles: { assistant: "secondary" },
      }),
    );
    expect(colors.assistant).toBe("teal");
  });

  it("moves an input role pointed at another role to that role's palette", () => {
    const colors = designUiColors(
      design({
        uiColors: { ...DMS_ROLES, primary: "rose", secondary: "teal" },
        inputRoles: { assistant: "primary" },
      }),
    );
    expect(colors.assistant).toBe("rose");
  });

  it("is what the DMS layer's app config hands Nuxt UI", () => {
    expect(appConfig.ui.colors).toEqual({ ...DMS_ROLES, assistant: "violet" });
  });
});

describe("branding.logo from the compiled design", () => {
  it("keeps the DMS logos when the design gives none", () => {
    expect(designBrandingLogo({ name: "Helio" }, DMS_LOGO)).toEqual(DMS_LOGO);
  });

  it("draws a slot's light file in dark mode when the design gives no dark one", () => {
    const logo = designBrandingLogo(
      { logo: { default: { light: "/brand/light.svg" } } },
      DMS_LOGO,
    );
    expect(logo.default).toEqual({
      light: "/brand/light.svg",
      dark: "/brand/light.svg",
    });
    expect(logo.collapsed).toEqual(DMS_LOGO.collapsed);
  });

  it("keeps the dark file the design gives, for every slot", () => {
    const files = { light: "/brand/light.png", dark: "/brand/dark.png" };
    const logo = designBrandingLogo(
      {
        logo: {
          default: files,
          collapsed: files,
          favicon: files,
          email: files,
        },
      },
      DMS_LOGO,
    );
    expect(logo).toMatchObject({
      default: files,
      collapsed: files,
      favicon: files,
      email: files,
    });
  });

  it("names a sidebar logo after the design's alt, else its brand name, and leaves the DMS name to the DMS logo", () => {
    const sidebar = { default: { light: "/brand/light.svg" } };
    expect(
      designBrandingLogo(
        { name: "Helio", logo: { ...sidebar, alt: "Helio CRM" } },
        DMS_LOGO,
      ).alt,
    ).toBe("Helio CRM");
    expect(
      designBrandingLogo({ name: "Helio", logo: sidebar }, DMS_LOGO).alt,
    ).toBe("Helio");
    expect(
      designBrandingLogo(
        { name: "Helio", logo: { favicon: { light: "/brand/icon.svg" } } },
        DMS_LOGO,
      ).alt,
    ).toBe("AntelopeJS DMS");
  });
});

describe("ui from the design's atom settings", () => {
  const dms = {
    button: {
      slots: { base: "rounded-md" },
      defaultVariants: { size: "md" },
      compoundVariants: [{ color: "primary", class: "dms-own" }],
    },
    kbd: { slots: { base: "font-mono" } },
  };
  const tuned = {
    defaultVariants: { variant: "soft" },
    compoundVariants: [{ class: { base: "dms-tune-button--all" } }],
  };

  it("puts the settings after the DMS's own compound variants and over its defaults, keeping its slots (fails when the design replaces the DMS theme of the key)", () => {
    expect(designUi(dms, design({ ui: { button: tuned } }))).toEqual({
      button: {
        slots: { base: "rounded-md" },
        defaultVariants: { size: "md", variant: "soft" },
        compoundVariants: [
          { color: "primary", class: "dms-own" },
          { class: { base: "dms-tune-button--all" } },
        ],
      },
    });
  });

  it("touches no key the settings leave alone (fails when every theme is rewritten)", () => {
    expect(designUi(dms, design())).toEqual({});
  });
});
