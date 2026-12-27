import type {
  ColorMode,
  ComponentAtom,
  ComponentAtomName,
  ComponentUi,
  DESIGN_PRESETS,
  Role,
  SETTING_CHOICES,
  SETTING_STEPS,
} from "@antelopejs/dms-design";

/** A logo of one slot, as URLs the dashboard serves: its light file, and its dark file when the design system names one. */
export interface DmsDesignLogo {
  readonly light: string;
  readonly dark?: string;
}

/** The brand of the project's platform design system: the application name and the logo of each slot. */
export interface DmsDesignBrand {
  readonly name?: string;
  readonly logo?: {
    readonly alt?: string;
    readonly default?: DmsDesignLogo;
    readonly collapsed?: DmsDesignLogo;
    readonly favicon?: DmsDesignLogo;
    readonly email?: DmsDesignLogo;
  };
}

/** The default export of `virtual:dms-design`: the design system the DMS compiles from its default and the project's platform design system, `design/` for `default`, else `design-systems/<name>/`. */
export interface DmsDesign {
  /** The palette of each color role, for the Nuxt UI `ui.colors` app config. */
  readonly uiColors: Readonly<Partial<Record<Role, string>>>;
  /** The color modes the design system supports, light before dark: one mode fixes the dashboard in it. */
  readonly colorModes: readonly ColorMode[];
  /** The role each DMS input role follows. */
  readonly inputRoles: Readonly<Record<string, Role>>;
  /** What the design system's atom settings add to the Nuxt UI `ui` app config, by key. */
  readonly ui: ComponentUi;
  readonly brand: DmsDesignBrand;
  /**
   * Whether this build shows the design to its author on this machine: the
   * development server, or a watching build such as the e-mail bundle the
   * development dashboard renders, whose logos the plugin inlines because no
   * server serves its files. E-mails then keep a logo from a private host or
   * inlined; a production build is never a preview.
   */
  readonly preview: boolean;
}

/**
 * The default export of `virtual:dms-design/settings`: what any design system
 * can tune, the same for every project, for the mockup editor.
 */
export interface DmsDesignSettings {
  /** The closed list of atoms a design system tunes. */
  readonly atoms: Readonly<Partial<Record<ComponentAtomName, ComponentAtom>>>;
  /** The steps of each stepped setting. */
  readonly settingSteps: typeof SETTING_STEPS;
  /** The values of each named choice, such as the layout of the sidebar. */
  readonly settingChoices: typeof SETTING_CHOICES;
  readonly presets: typeof DESIGN_PRESETS;
}

/**
 * The default export of `virtual:dms-design/resolved`: the value of each
 * variable in light and in dark, at normal contrast, for targets that run no
 * CSS variables, such as e-mails. It holds the tokens, the palette steps of
 * each role under their Nuxt UI names and the formulas no token replaces,
 * every color in sRGB, `#rrggbb` or `rgba()`.
 */
export interface DmsDesignResolved {
  readonly light: Readonly<Record<string, string>>;
  readonly dark: Readonly<Record<string, string>>;
}

/**
 * The default export of `virtual:dms-design/public`: what a sketch's frame
 * receives from the dashboard.
 */
export interface DmsDesignPublic {
  /** The names of the public variables, such as `--ui-primary`, sorted. */
  readonly variables: readonly string[];
  /** Each `--sketch-*` variable of older sketches, with the public variable it stands for. */
  readonly aliases: Readonly<Record<string, string>>;
}

/** What the development server sends with `dms:design-changed`, after a file of the platform design system's folder changed, or `design-systems/platform.json` moved the platform. */
export interface DmsDesignChange {
  /** The file, relative to the platform system's folder, with `/` separators; `platform.json` when the platform moved. */
  readonly file: string;
}

/** What the development server sends with `dms:design-system-changed`, after a file of a design system's folder changed. */
export interface DmsDesignSystemChange {
  /** The name of the design system: `default` for `design/`. */
  readonly system: string;
}
