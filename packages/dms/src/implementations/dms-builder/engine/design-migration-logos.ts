import type {
  DesignJsonObject,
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

export interface LogoMoves {
  readonly logo: DesignLogo | undefined;
  readonly writes: readonly StagedWrite[];
  readonly removals: readonly string[];
  readonly warnings: readonly OpWarning[];
  readonly moved: readonly MovedThemeValue[];
  readonly kept: readonly KeptThemeValue[];
}

export interface LogoSource {
  readonly appConfig: SourceFile;
  readonly file: string;
  readonly publicDirectory: string;
  readonly fromLayer: (publicPath: string) => string;
}

export const NO_LOGOS: LogoMoves = {
  logo: undefined,
  writes: [],
  removals: [],
  warnings: [],
  moved: [],
  kept: [],
};

const STAYS = "branding.logo stays in the app config";

/** The merge patch that sets each slot of `logo` whole: a slot with no dark file drops the design's. */
export function logoPatch(logo: DesignLogo): DesignJsonObject {
  const patch: DesignJsonObject =
    logo.alt === undefined ? {} : { alt: logo.alt };
  for (const slot of LOGO_SLOTS) {
    const files = logo[slot];
    if (files !== undefined) {
      patch[slot] = { light: files.light, dark: files.dark ?? null };
    }
  }
  return patch;
}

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
