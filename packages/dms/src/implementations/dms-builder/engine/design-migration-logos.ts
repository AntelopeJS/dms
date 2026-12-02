import type {
  KeptThemeValue,
  MovedThemeValue,
  OpWarning,
} from "@antelopejs/interface-dms-builder";
import type { SourceFile } from "ts-morph";
import { readLegacyLogo } from "./design-legacy-logos";
import { LOGO_MODES, LOGO_SLOTS } from "./design-logo-files";
import {
  type DesignLogo,
  stageLogoMigration,
  type StagedWrite,
} from "./design-logos";
import { isString } from "./scalar-guards";

/** Where the logos of the layer's app config go: the design's `brand.logo`, its files, and the report. */
export interface LogoMoves {
  /** `brand.logo` once the app config's logos moved in, undefined when none moved. */
  readonly logo: DesignLogo | undefined;
  readonly writes: readonly StagedWrite[];
  /** Files of `design/brand/` the moved logos replace. */
  readonly removals: readonly string[];
  /** What the logo writer changed in a file it copied, such as a sanitized SVG. */
  readonly warnings: readonly OpWarning[];
  readonly moved: readonly MovedThemeValue[];
  readonly kept: readonly KeptThemeValue[];
}

/** The layer's app config, and where its logo files are. */
export interface LogoSource {
  /** Edited in memory. */
  readonly appConfig: SourceFile;
  /** The app config's path, relative to the layer. */
  readonly file: string;
  /** Absolute path of the `public/` the logo paths point in. */
  readonly publicDirectory: string;
  /** A public path, `/branding/logo.svg`, as a path relative to the layer. */
  readonly fromLayer: (publicPath: string) => string;
}

/** No logo moves: the app config sets none. */
export const NO_LOGOS: LogoMoves = {
  logo: undefined,
  writes: [],
  removals: [],
  warnings: [],
  moved: [],
  kept: [],
};

const STAYS = "branding.logo stays in the app config";

/**
 * Moves the logos of the app config's `branding.logo` into the design with
 * the logo writer, which copies their files into `design/brand/` and leaves
 * them in `public/`. An app config that sets the logos in code, or a logo
 * the writer refuses, keeps them all where they are, with the reason.
 */
export function migrateLogos(
  source: LogoSource,
  designDirectory: string,
  current: DesignLogo | undefined,
): LogoMoves {
  const legacy = readLegacyLogo(source.appConfig);
  if (legacy === undefined) return NO_LOGOS;
  if (isString(legacy)) {
    return {
      ...NO_LOGOS,
      kept: [
        {
          from: source.file,
          what: "branding.logo",
          reason: `${legacy}: ${STAYS}`,
        },
      ],
    };
  }
  const staged = stageLogoMigration({
    appConfig: source.appConfig,
    publicDirectory: source.publicDirectory,
    designDirectory,
    current,
  });
  if (staged.issues.length > 0) {
    return {
      ...NO_LOGOS,
      kept: staged.issues.map((issue) => ({
        from: source.file,
        what: `branding.logo${issue.pointer.replace(/^\/logos/u, "").replaceAll("/", ".")}`,
        reason: `${issue.message}: ${STAYS}`,
      })),
    };
  }
  const moved: MovedThemeValue[] = [];
  const kept = new Map<string, KeptThemeValue>();
  if (legacy.alt !== undefined) {
    moved.push({
      from: source.file,
      what: `branding.logo.alt = ${legacy.alt}`,
      to: "theme.json brand.logo.alt",
    });
  }
  for (const slot of LOGO_SLOTS) {
    for (const mode of LOGO_MODES) {
      const from = legacy.logos[slot]?.[mode];
      const to = staged.logo?.[slot]?.[mode];
      if (from === undefined || to === undefined) continue;
      moved.push({
        from: source.file,
        what: `branding.logo.${slot}.${mode} = ${from}`,
        to: `theme.json brand.logo.${slot}.${mode} = ${to}`,
      });
      kept.set(from, {
        from: source.fromLayer(from),
        what: "logo file",
        reason: `copied to design/${to}: it stays in public/, which something the migration does not read may still serve`,
      });
    }
  }
  return {
    logo: staged.logo,
    writes: staged.writes,
    removals: staged.removals,
    warnings: staged.warnings.filter(
      (warning) => warning.code !== "logo_left_in_public",
    ),
    moved,
    kept: [...kept.values()],
  };
}
