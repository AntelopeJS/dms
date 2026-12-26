import { InterfaceFunction } from "@antelopejs/interface-core";
import type { MutationOpts, OpResult } from "./results";

/** A value the files of a design system hold: JSON. */
export type DesignJson =
  | string
  | number
  | boolean
  | null
  | DesignJson[]
  | { [key: string]: DesignJson };

/** A JSON object of a design file, such as a DTCG token tree. */
export type DesignJsonObject = { [key: string]: DesignJson };

/** The seven Nuxt UI color roles, each of which a design system points at a palette. */
export type DesignRole =
  | "primary"
  | "secondary"
  | "success"
  | "info"
  | "warning"
  | "error"
  | "neutral";

/** The two color modes a design system resolves its tokens for. */
export type ColorMode = "light" | "dark";

/**
 * The token files of the layout the builder writes, by where their tokens
 * apply: `base` in both modes, `light` and `dark` in one mode, over `base`.
 */
export type DesignTokenFile = "base" | "light" | "dark";

/** Where the dashboard shows a logo. */
export type LogoSlot = "default" | "collapsed" | "email" | "favicon";

/**
 * A logo file sent with an update, for one slot in one color mode. Of two
 * uploads for the same slot and mode, the last one wins.
 */
export interface LogoUpload {
  slot: LogoSlot;
  /** A slot with a `dark` file needs a `light` one too. */
  mode: ColorMode;
  /**
   * `image/svg+xml`, `image/png`, `image/jpeg`, `image/webp`, or
   * `image/x-icon` (also as `image/vnd.microsoft.icon`). The `email` slot
   * takes `image/png` or `image/jpeg` only, the formats every mail client
   * shows.
   */
  contentType: string;
  /** The file's bytes, 512 KiB at most once decoded. */
  base64Content: string;
}

/**
 * A design system of the project, in the layout the builder writes in its
 * folder: `theme.json`, `vision.md`, and one DTCG token file per
 * {@link DesignTokenFile} under `tokens/`, which the resolver document
 * `tokens/design.resolver.json` lists. It holds only what the project
 * changes: the DMS default design system lies under it.
 */
export interface DesignDocument {
  /**
   * `theme.json` without the two paths the builder writes, `vision` and
   * `resolver`:
   * - `brand`: the name, and the logo of each slot in each mode, a file of
   *   `brand/`.
   * - `colorModes`: `["light"]`, `["dark"]` or both, both when absent.
   * - `roles`: the palette of each color role.
   * - `inputRoles`: the role each DMS input role follows.
   * - `components`: the settings of the atoms the system tunes, by atom
   *   (`button`, `badge`, `input`, `card`, `label`, `sidebar`, `nav`,
   *   `iconWell`, `surface`, `chart`, `canvas`), then by scope, then by
   *   setting, as `{ chart: { "*": { grid: "dashed" } } }`. The scope `*` is
   *   the whole atom. `button` and `badge` also take a color role (`primary`),
   *   or a role and a fill (`primary-solid`). `COMPONENT_ATOMS`,
   *   `SETTING_STEPS` and `SETTING_CHOICES` of `@antelopejs/dms-design` list
   *   the settings of each atom and their values. Any other value is refused.
   * - `$extensions["com.antelopejs.dms"].seeds`: the color or the palette the
   *   editor made each role's own palette from, with the steps edited by hand.
   */
  theme: DesignJsonObject;
  /** The text of `vision.md`, the brand vision an agent reads before it designs. */
  vision?: string;
  /** The DTCG tokens of each token file, `{}` for a file the design does not have. */
  tokens: Record<DesignTokenFile, DesignJsonObject>;
}

/** What a design system compiles to, with the DMS default under it. */
export interface CompiledDesignValues {
  /** The palette of each color role, the project's over the DMS default's. */
  colors: Partial<Record<DesignRole, string>>;
  /** The role each DMS input role follows, such as `assistant`. */
  inputRoles: Record<string, DesignRole>;
  /**
   * The color modes the design system supports, light before dark: both
   * unless its `theme.json` lists one. A system with one mode renders in it
   * whatever the person picks.
   */
  colorModes: ColorMode[];
  /** The CSS value of every variable the design system declares, in each mode, at normal contrast. */
  values: Record<ColorMode, Record<string, string>>;
  /** The same values at increased contrast, in each mode. */
  increasedContrast: Record<ColorMode, Record<string, string>>;
}

/** A value the migration of the theme layer moves into the platform's design system, and where it goes. */
export interface MovedThemeValue {
  /** The file of the layer it is in, relative to the layer. */
  from: string;
  /** The declaration or the key, as `:root { --color-brand-500 }` or `ui.colors.primary = brand`. */
  what: string;
  /** Where it goes in the system, as `tokens/base.tokens.json color.brand.500`, or why nothing needs to hold it. */
  to: string;
}

/** Something the migration of the theme layer leaves in the layer, and why. */
export interface KeptThemeValue {
  /** The file of the layer it is in, relative to the layer. */
  from: string;
  /** The declaration, the import or the kind of file that stays. */
  what: string;
  /** Why it stays, in a sentence for a person. */
  reason: string;
}

/**
 * The theme a project's frontend layer held before `design/`, as the
 * migration reads it: the custom properties of the stylesheets its entry
 * imports, the palettes of `ui.colors` and the logos of `branding.logo` in
 * its app config, and the logo and font files of `public/branding/`. What
 * moves leaves the layer, and what stays is listed with its reason.
 */
export interface ThemeLayerMigration {
  /** Absolute path of the layer. */
  layer: string;
  /**
   * From `GetDesign`, what an update with `migrateThemeLayer` would move. From
   * `UpdateDesign`, what it moved.
   */
  moved: MovedThemeValue[];
  kept: KeptThemeValue[];
}

/**
 * A design system as the builder reads it. A system in a layout other than the
 * one the builder writes compiles all the same, but is `editable: false`,
 * with the `reason`, and `UpdateDesign` refuses to write it.
 */
export type DesignStructure = {
  /** The system read, and whether it is the platform's, the one the live dashboard is built from. */
  system: { name: string; platform: boolean };
  /** Absolute path of the folder of the system read: `design/` for `default`, `design-systems/<name>/` for another. */
  directory: string;
  /**
   * Whether the system has files of its own (`theme.json`). Without them, the
   * DMS default applies, and the first update creates them.
   */
  exists: boolean;
  compiled: CompiledDesignValues;
  /** Hash of the design files (not the logo and font files) → pass back as `expectedVersion`. */
  version: string;
  /**
   * The values the project's frontend layer still holds from its theme, which
   * an update with `migrateThemeLayer` moves into the platform's design
   * system: absent when the layer holds none, and when the read names a
   * `mockup`.
   */
  themeLayer?: ThemeLayerMigration;
} & (
  | { editable: true; document: DesignDocument }
  | { editable: false; reason: string }
);

/**
 * A change to a design system. `theme` and `tokens` are JSON merge
 * patches (RFC 7386): an object merges key by key, `null` removes a key, and
 * any other value replaces it. In a token file, a token's `$value` replaces
 * the one before whole: a color never keeps a component of the color it
 * replaces.
 */
export interface DesignUpdate {
  /**
   * The user action this change carries out, in a few words ("Use the
   * client's violet for the buttons"). Every write names one: the backend log
   * shows it, and the editor labels its history entry with it. One line of 200
   * characters at most.
   */
  action: string;
  /**
   * Where the update starts from: `"dms-default"`, or a preset
   * `@antelopejs/dms-design` ships (`"clean"`, `"editorial"`, `"brutalist"`,
   * `"pastel"`, `"terminal"` or `"glass"`). It applies first: the system's `theme` and
   * `tokens` become the preset's, except `theme.brand` (the name and the logos)
   * and the vision, which stay; the update's own `theme`, `tokens`, `vision` and
   * `uploads` apply over the result, as `migrateThemeLayer` describes for its
   * own step. `"dms-default"` leaves a system with no differences: its theme
   * holds only its brand, and its tokens are all empty. Refused with
   * `invalid_config` for any other value.
   */
  preset?: string;
  /**
   * Merged into `theme.json`. `vision` and `resolver` are the builder's to
   * write. An empty object changes nothing.
   */
  theme?: DesignJsonObject;
  /** The text of `vision.md`, 2000 characters at most; `null` removes it. */
  vision?: string | null;
  /** Merged into each token file. A group left without a token is removed. */
  tokens?: Partial<Record<DesignTokenFile, DesignJsonObject>>;
  /**
   * Logo files written to the system's `brand/`, each named after its content
   * and set for its slot and mode in `brand.logo`, over what `theme` says.
   */
  uploads?: LogoUpload[];
  /**
   * Moves the theme the project's frontend layer still holds into the
   * platform's design system first, in the same write, and takes it out of
   * the layer: the update's own patches apply over the result. `GetDesign`'s
   * `themeLayer` lists what moves. Refused with `unsupported` for an update
   * with a `mockup`.
   */
  migrateThemeLayer?: true;
}

/**
 * Which design system an operation reads or writes: the one the named mockup
 * uses, or the platform's, the one the live dashboard is built from, when none
 * is named.
 */
export interface DesignTarget {
  /**
   * The mockup's name. Its system is the one the `design` field of its spec
   * names, or the platform's when the field is absent or names none that
   * exists.
   */
  mockup?: string;
}

/** What an update changed. */
export interface DesignUpdated {
  /** The design's new `version`, for the next `expectedVersion`. */
  version: string;
  /**
   * The palette of each color role and each input role after the update, as
   * the dashboard gives Nuxt UI its `ui.colors`: an input role takes the
   * palette of the role it follows.
   */
  colors: Record<string, string>;
  /**
   * Each variable whose value the update changed, in each mode: its new
   * value, or `null` when the update removed it. Besides the compiled values,
   * the variables Nuxt UI derives from `colors` count: each input role's
   * `--ui-color-<input role>-<step>`, and `--ui-<color>`, the 500 step in
   * light and the 400 in dark, for a color the design gives no value.
   */
  changed: Record<ColorMode, Record<string, string | null>>;
  /** What `migrateThemeLayer` moved out of the layer, and what it left there. */
  themeLayer?: ThemeLayerMigration;
}

/**
 * A design system of the project, compiled over the DMS default: the system
 * the `target`'s mockup uses, or the platform's system without one. A system
 * without files reads the DMS default, `exists: false`, and its first update
 * creates them. Fails with `not_found` when the mockup does not exist, and
 * with `invalid_config` when the design files do not compile, listing every
 * problem.
 */
export const GetDesign =
  InterfaceFunction<
    (target?: DesignTarget) => Promise<OpResult<DesignStructure>>
  >();

/**
 * Applies an update to a design system and writes it in one transaction: every
 * file is checked, and the result compiled with the DMS default, before any is
 * written. The system is the one the `mockup` uses, or the platform's without
 * one; an update to the platform's system changes the live dashboard at once.
 *
 * A `fontFamily` token gets the files of its first family, downloaded once into
 * the system's `fonts/` with their license. A font of the catalog
 * `@antelopejs/dms-design` exports comes from Fontsource. A font that devices
 * carry, such as Georgia, is used as named. Any other family comes from Google
 * Fonts: its upright Latin faces, under the SIL Open Font License, for three
 * new families at most per update. A token that names one downloaded font
 * alone gets the fallbacks of its category. A font no token names any more has
 * its files deleted, and a file the author put in `fonts/` stays. A family
 * Google Fonts does not have is refused with `unsupported`, nothing written,
 * and so is a download that fails or takes too long: 20 seconds for one file,
 * 30 for everything from Google Fonts.
 *
 * SVG logos are written sanitized, with an `svg_sanitized` warning when
 * anything that runs or fetches was taken out. A logo file the builder wrote
 * is deleted once no slot uses it. The files an update leaves empty are
 * removed.
 *
 * Refused with `not_found` when the mockup does not exist; with
 * `invalid_config` when the update is not shaped like a {@link DesignUpdate},
 * names no action, or gives a design that does not compile; with
 * `unsupported` when the system is in a layout the builder does not write, and
 * for `migrateThemeLayer` with a `mockup`; with `stale` when `expectedVersion`
 * is not the current one.
 */
export const UpdateDesign =
  InterfaceFunction<
    (
      update: DesignUpdate,
      opts?: MutationOpts & DesignTarget,
    ) => Promise<OpResult<DesignUpdated>>
  >();

/** The project's frontend layer: the frontend module its Vue components, pages and plugins live in. */
export interface FrontendLayer {
  /**
   * The name of the frontend module the project registers. For a layer this
   * operation writes, the project's package name followed by `-frontend`.
   */
  name: string;
  /** Absolute path of the layer's source directory. */
  sourcePath: string;
}

/**
 * Creates the project's frontend layer, for Vue code of its own: custom
 * components, pages, plugins. It writes `frontend-vue/` at the project root,
 * with a `package.json` and an entry, and the frontend module that declares
 * it: `src/frontend-module.ts`, named as `dmsFrontend` in the project's
 * `package.json` for the frontend loader and registered from the project's
 * `start()` above the DMS. The design system needs no layer: it lives in
 * `design/` and `design-systems/`.
 *
 * A project that already has a layer gets it back, and a layer the project
 * registers without declaring it is declared. A layer that is declared is
 * returned unchanged, and nothing is written. Refused with `unsupported` when
 * the project registers the layer in a way it cannot rewrite, or has no
 * `main` naming its compiled entry.
 *
 * The backend reloads with the registration; the frontend dev server reads
 * its frontend modules at startup, so it needs a restart to serve the layer.
 */
export const CreateFrontendLayer =
  InterfaceFunction<() => Promise<OpResult<FrontendLayer>>>();
