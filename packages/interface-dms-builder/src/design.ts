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

/** A logo file sent with an update, for one slot in one color mode. */
export interface LogoUpload {
  slot: LogoSlot;
  mode: ColorMode;
  /**
   * `image/svg+xml`, `image/png`, `image/jpeg`, `image/webp`, or
   * `image/x-icon` (also as `image/vnd.microsoft.icon`). The `email` slot
   * takes `image/png` or `image/jpeg` only, the formats every mail client
   * shows.
   */
  contentType: string;
  base64Content: string;
}

/**
 * A project's own design system, in the layout the builder writes in
 * `design/`: `theme.json`, `vision.md`, and one DTCG token file per
 * {@link DesignTokenFile} under `tokens/`, which the resolver document
 * `tokens/design.resolver.json` lists. It holds only what the project
 * changes: the DMS default design system lies under it.
 */
export interface DesignDocument {
  /**
   * `theme.json` without the two paths the builder writes, `vision` and
   * `resolver`: `brand` (the name, and the logos in `brand/`), `roles`,
   * `inputRoles` and `$extensions`.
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
  /** The CSS value of every variable the design system declares, in each mode, at normal contrast. */
  values: Record<ColorMode, Record<string, string>>;
  /** The same values at increased contrast, in each mode. */
  increasedContrast: Record<ColorMode, Record<string, string>>;
}

/** A value the migration of the theme layer moves into `design/`, and where it goes. */
export interface MovedThemeValue {
  /** The file of the layer it is in, relative to the layer. */
  from: string;
  /** The declaration or the key, as `:root { --color-brand-500 }` or `ui.colors.primary = brand`. */
  what: string;
  /** Where it goes in `design/`, as `tokens/base.tokens.json color.brand.500`, or why nothing needs to hold it. */
  to: string;
}

/** Something the migration of the theme layer leaves in the layer, and why. */
export interface KeptThemeValue {
  /** The file of the layer it is in, relative to the layer. */
  from: string;
  what: string;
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
  moved: MovedThemeValue[];
  kept: KeptThemeValue[];
}

/**
 * A project's design system as the builder reads it. A `design/` in a layout
 * other than the one the builder writes compiles all the same, but is
 * `editable: false`, with the `reason`, and `UpdateDesign` refuses to write it.
 */
export type DesignStructure = {
  /** Absolute path of the design directory read: the project's `design/`, or a mockup's draft. */
  directory: string;
  /**
   * Whether the project has a design system of its own (`design/theme.json`).
   * Without one, the DMS default applies, and the first update creates it.
   */
  exists: boolean;
  compiled: CompiledDesignValues;
  /** Hash of the design files (not the logo and font files) → pass back as `expectedVersion`. */
  version: string;
  /**
   * The values the project's frontend layer still holds from its theme, which
   * an update with `migrateThemeLayer` moves into `design/`: absent when the
   * layer holds none.
   */
  themeLayer?: ThemeLayerMigration;
  /** Where the mockup editor writes the project's design system: a draft per mockup, or `design/` directly. */
  edits: DesignEdits;
  /** The mockup's draft, when the read names a mockup. */
  draft?: DesignDraft;
} & (
  | { editable: true; document: DesignDocument }
  | { editable: false; reason: string }
);

/**
 * A change to a project's design system. `theme` and `tokens` are JSON merge
 * patches (RFC 7386): an object merges key by key, `null` removes a key, and
 * any other value replaces it. In a token file, a token's `$value` replaces
 * the one before whole: a color never keeps a component of the color it
 * replaces.
 */
export interface DesignUpdate {
  /**
   * The user action this change carries out, in a few words ("Use the
   * client's violet for the buttons"). Every write names one: the backend log
   * shows it, and the editor labels its history entry with it.
   */
  action: string;
  /** Merged into `theme.json`. `vision` and `resolver` are the builder's to write. */
  theme?: DesignJsonObject;
  /** The text of `vision.md`; `null` removes the vision. */
  vision?: string | null;
  /** Merged into each token file. */
  tokens?: Partial<Record<DesignTokenFile, DesignJsonObject>>;
  /**
   * Logo files written to `design/brand/`, each named after its content and
   * set for its slot and mode in `brand.logo`, over what `theme` says.
   */
  uploads?: LogoUpload[];
  /**
   * Moves the theme the project's frontend layer still holds into `design/`
   * first, in the same write, and takes it out of the layer: the update's own
   * patches apply over the result. `GetDesign`'s `themeLayer` lists what moves.
   */
  migrateThemeLayer?: true;
}

/**
 * Where the mockup editor writes changes to the design system: `draft`, the
 * default, keeps them in a draft of the mockup they are made in until they
 * are applied to `design/`; `direct` writes `design/` at once.
 */
export type DesignEdits = "draft" | "direct";

/**
 * A value of a design system, by its JSON pointer into a {@link DesignDocument}:
 * `/theme/roles/primary`, a whole token as `/tokens/base/color/brand/500`, or
 * `/vision`. `null` when the design does not set it.
 */
export type DesignLeafValue = DesignJson;

/** A value both the draft and `design/` changed since the draft started, differently. */
export interface DesignOverlap {
  pointer: string;
  /** The value when the draft started. */
  base: DesignLeafValue;
  /** The value `design/` holds now. */
  project: DesignLeafValue;
  /** The value the draft holds. */
  draft: DesignLeafValue;
}

/**
 * A mockup's draft of the design system: `design/` with the changes made in
 * the mockup, kept in `mockups/<name>/design-draft/` until they are applied.
 * Values the draft does not change follow `design/`.
 */
export interface DesignDraft {
  mockup: string;
  /** Whether the mockup holds a draft; without one it reads as `design/`. */
  exists: boolean;
  /** The pointer of each value the draft holds other than `design/`. */
  changes: string[];
  /** The values `design/` changed since the draft started that the draft changed too. */
  overlaps: DesignOverlap[];
}

/** Which design system an operation reads or writes: a mockup's draft, or `design/` when none is named. */
export interface DesignTarget {
  mockup?: string;
}

/** For each overlapping value, the side an apply keeps, by pointer. */
export type DesignOverlapChoices = Record<string, "project" | "draft">;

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
 * The project's design system: its `design/` compiled over the DMS default.
 * A project without `design/` reads the DMS default, `exists: false`, and
 * its first update creates the directory. Fails with `invalid_config` when
 * the design files do not compile, listing every problem.
 */
export const GetDesign =
  InterfaceFunction<
    (target?: DesignTarget) => Promise<OpResult<DesignStructure>>
  >();

/**
 * Applies an update to the project's design system and writes it in one
 * transaction: every file is checked, and the result compiled with the DMS
 * default, before any is written.
 *
 * A token whose font family starts with a font the builder hosts gets that
 * font's files, downloaded once into `design/fonts/`; one no token uses any
 * more is deleted. A download that fails is refused with `unsupported`,
 * nothing written. SVG logos are written sanitized, with an `svg_sanitized`
 * warning when anything that runs or fetches was taken out.
 *
 * With a `mockup`, the update goes to that mockup's draft instead, which
 * starts as a copy of `design/` on its first update; `design/` is not
 * written. Refused with `unsupported` while the project's edits are
 * `direct`, and for `migrateThemeLayer`.
 *
 * Refused with `invalid_config` when the update is not shaped like a
 * {@link DesignUpdate}, names no action, or gives a design that does not
 * compile; with `unsupported` when `design/` is in a layout the builder does
 * not write; with `stale` when `expectedVersion` is not the current one.
 */
export const UpdateDesign =
  InterfaceFunction<
    (
      update: DesignUpdate,
      opts?: MutationOpts & DesignTarget,
    ) => Promise<OpResult<DesignUpdated>>
  >();

/**
 * Applies a mockup's draft to `design/` in one write, and removes the draft.
 * Every overlap needs a choice in `keep`: `project` keeps what `design/`
 * holds, `draft` takes the draft's value. Refused with `not_found` when the
 * mockup has no draft, with `unsupported` when an overlap has no choice, and
 * with `stale` when `expectedVersion` is not the draft's.
 */
export const ApplyDesignDraft =
  InterfaceFunction<
    (
      mockup: string,
      opts?: MutationOpts & { keep?: DesignOverlapChoices },
    ) => Promise<OpResult<DesignUpdated>>
  >();

/** Removes a mockup's draft; `design/` does not change. Refused with `not_found` when there is none. */
export const DiscardDesignDraft =
  InterfaceFunction<(mockup: string) => Promise<OpResult<DesignDraft>>>();

/**
 * Takes back the last apply or discard of a mockup's draft: the draft comes
 * back, and an apply's `design/` goes back to what it held. Refused with
 * `not_found` when there is nothing to take back, and with `stale` when
 * `design/` changed since the apply.
 */
export const RestoreDesignDraft =
  InterfaceFunction<(mockup: string) => Promise<OpResult<DesignDraft>>>();

/**
 * Sets where the mockup editor writes the design system, in
 * `mockups/settings.json`. Refused with `unsupported` when switching to
 * `direct` while mockups hold drafts, which it names.
 */
export const SetDesignEdits =
  InterfaceFunction<(edits: DesignEdits) => Promise<OpResult<DesignEdits>>>();

/** The project's frontend layer: the frontend module its Vue components, pages and plugins live in. */
export interface FrontendLayer {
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
 * `design/`.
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
