import fs from "node:fs";
import path from "node:path";
import type { DesignEnvelope } from "@antelopejs/dms-design";
import type {
  LogoSlot,
  LogoUpload,
  OpWarning,
  ValidationIssue,
} from "@antelopejs/interface-dms-builder";
import type { SourceFile } from "ts-morph";
import {
  type LogoPaths,
  readLegacyLogo,
  removeLegacyLogo,
} from "./design-legacy-logos";
import {
  checkLogo,
  type CheckedLogo,
  LOGO_MODES,
  LOGO_SLOTS,
  type LogoFile,
  type LogoMode,
  logoContentType,
  OWNED_LOGO_NAME,
  slotAccepts,
} from "./design-logo-files";
import { isString } from "./scalar-guards";

export type { LogoPaths } from "./design-legacy-logos";

/** The only folder of the design directory the dashboard serves files from. */
const BRAND_DIRECTORY = "brand";

const OWNED_DESIGN_LOGO = new RegExp(`^${BRAND_DIRECTORY}/${OWNED_LOGO_NAME}$`);

const PATH_SEGMENT = /^[\w.-]+$/;

/**
 * A path an earlier builder gave a logo in the layer's `public/`: rooted,
 * never climbing out, and never `//host/…`.
 */
const PUBLIC_PATH = /^\/(?!\/)(?!.*\.\.)[\w./-]+$/;

/**
 * `brand.logo` of a design's `theme.json`: the file of each slot, light and
 * optionally dark, as a path in the design directory (`brand/logo.svg`), and
 * the name a screen reader announces. The dashboard draws the light file in
 * dark mode when the slot has no dark one.
 */
export type DesignLogo = NonNullable<
  NonNullable<DesignEnvelope["brand"]>["logo"]
>;

/** A save of the logos, as `stageDesignLogos` takes it. */
export interface DesignLogoChange {
  /** Absolute path of the design directory. */
  designDirectory: string;
  /** `brand.logo` as `theme.json` holds it before the save. */
  current: DesignLogo | undefined;
  /**
   * The file wanted for each slot and mode: a path in the design directory
   * (`brand/logo.svg`), or a path of the layer's `public/` an earlier builder
   * wrote (`/branding/logo.svg`), whose file is copied into `brand/`. A slot
   * left out has no logo of the design, and a dark file left out follows the
   * light one.
   */
  logos: LogoPaths;
  /** Files sent with the save, each replacing what `logos` says for its slot and mode; of two for one slot and mode, the last. */
  uploads: readonly LogoUpload[];
  /** The name a screen reader announces for the logo. */
  alt?: string;
  /** Absolute path of the layer's `public/`, where the public paths of `logos` are read from. */
  publicDirectory?: string;
}

/** A file a save writes, absolute. */
export interface StagedWrite {
  filePath: string;
  bytes: Buffer;
}

/**
 * What a save of the logos changes, with nothing written: the caller writes
 * `writes`, deletes `removals` and sets `brand.logo` of `theme.json` to `logo`
 * in one batch of its own, and writes nothing when `issues` holds any.
 */
export interface StagedDesignLogos {
  /** `brand.logo` after the save, undefined when it sets no slot and no alt. */
  logo: DesignLogo | undefined;
  /** The logo files `logo` names that the design directory lacks or holds with other bytes. */
  writes: StagedWrite[];
  /** Absolute paths of the builder-named files of `brand/` that `current` used and `logo` does not. */
  removals: string[];
  warnings: OpWarning[];
  /** Why the save cannot be written, each at its pointer (`/logos/<slot>/<mode>`, `/uploads/<index>`). */
  issues: ValidationIssue[];
}

/** A slot and a mode, as `default.light`. */
type SlotMode = `${LogoSlot}.${LogoMode}`;

interface StagedFile {
  path: string;
  logo: CheckedLogo;
  slots: LogoSlot[];
}

function keyOf(slot: LogoSlot, mode: LogoMode): SlotMode {
  return `${slot}.${mode}`;
}

function isDesignPath(value: string): boolean {
  const segments = value.split("/");
  return (
    segments.length > 1 &&
    segments[0] === BRAND_DIRECTORY &&
    segments.every(
      (segment) =>
        PATH_SEGMENT.test(segment) && segment !== "." && segment !== "..",
    )
  );
}

function isFile(filePath: string): boolean {
  return fs.statSync(filePath, { throwIfNoEntry: false })?.isFile() ?? false;
}

function readFile(filePath: string): Buffer | undefined {
  return isFile(filePath) ? fs.readFileSync(filePath) : undefined;
}

/**
 * Whether the design directory holds this file, its real path inside the
 * directory's: the dashboard serves no file a link takes out of it.
 */
function holdsFile(designDirectory: string, designPath: string): boolean {
  const filePath = path.join(designDirectory, designPath);
  if (!isFile(filePath)) {
    return false;
  }
  const inside = path.relative(
    fs.realpathSync(designDirectory),
    fs.realpathSync(filePath),
  );
  return !inside.startsWith("..") && !path.isAbsolute(inside);
}

class LogoStaging {
  readonly issues: ValidationIssue[] = [];
  readonly files: StagedFile[] = [];
  /** The path in the design directory each slot and mode gets. */
  readonly chosen = new Map<SlotMode, string>();

  constructor(private readonly change: DesignLogoChange) {}

  stage(logo: CheckedLogo): void {
    const twin = this.files.find(
      (file) =>
        path.extname(file.path) === path.extname(logo.fileName) &&
        file.logo.bytes.equals(logo.bytes),
    );
    const file = twin ?? {
      path: `${BRAND_DIRECTORY}/${logo.fileName}`,
      logo,
      slots: [],
    };
    if (!twin) {
      this.files.push(file);
    }
    file.slots.push(logo.slot);
    this.chosen.set(keyOf(logo.slot, logo.mode), file.path);
  }

  check(pointer: string, file: LogoFile): CheckedLogo | undefined {
    const checked = checkLogo(file);
    if (isString(checked)) {
      this.issues.push({ pointer, message: checked });
      return undefined;
    }
    return checked;
  }

  stageUploads(): Set<SlotMode> {
    const last = new Map<SlotMode, CheckedLogo>();
    this.change.uploads.forEach((upload, index) => {
      const logo = this.check(`/uploads/${index}`, {
        ...upload,
        bytes: Buffer.from(upload.base64Content, "base64"),
      });
      if (logo) {
        last.set(keyOf(logo.slot, logo.mode), logo);
      }
    });
    for (const logo of last.values()) {
      this.stage(logo);
    }
    return new Set(last.keys());
  }

  choosePath(slot: LogoSlot, mode: LogoMode, value: string): void {
    const pointer = `/logos/${slot}/${mode}`;
    const { designDirectory, publicDirectory } = this.change;
    if (isDesignPath(value)) {
      if (!holdsFile(designDirectory, value)) {
        this.issues.push({
          pointer,
          message: `the design directory has no file ${value}`,
        });
      } else if (!slotAccepts(slot, path.extname(value).slice(1))) {
        this.issues.push({
          pointer,
          message: `the ${slot} logo must be a PNG or a JPEG, such as brand/logo.png: mail clients show no other image`,
        });
      } else {
        this.chosen.set(keyOf(slot, mode), value);
      }
      return;
    }
    const bytes =
      publicDirectory !== undefined && PUBLIC_PATH.test(value)
        ? readFile(path.join(publicDirectory, value))
        : undefined;
    const contentType = logoContentType(value);
    if (bytes === undefined || contentType === undefined) {
      this.issues.push({
        pointer,
        message: `${value} is not a logo file of the design directory, such as brand/logo.svg`,
      });
      return;
    }
    const logo = this.check(pointer, { slot, mode, contentType, bytes });
    if (logo) {
      this.stage(logo);
    }
  }

  chooseRequestedPaths(uploaded: Set<SlotMode>): void {
    for (const [slot, pathsByMode] of Object.entries(this.change.logos)) {
      const knownSlot = LOGO_SLOTS.find((known) => known === slot);
      if (!knownSlot) {
        this.issues.push({
          pointer: `/logos/${slot}`,
          message: `${slot} is not a logo slot`,
        });
        continue;
      }
      for (const [mode, value] of Object.entries(pathsByMode ?? {})) {
        const knownMode = LOGO_MODES.find((known) => known === mode);
        if (!knownMode) {
          this.issues.push({
            pointer: `/logos/${slot}/${mode}`,
            message: `${mode} is not a mode: light or dark`,
          });
        } else if (!uploaded.has(keyOf(knownSlot, knownMode))) {
          this.choosePath(knownSlot, knownMode, value);
        }
      }
    }
  }
}

function assembleLogo(
  alt: string | undefined,
  chosen: Map<SlotMode, string>,
  issues: ValidationIssue[],
): DesignLogo | undefined {
  const logo: DesignLogo = alt === undefined ? {} : { alt };
  for (const slot of LOGO_SLOTS) {
    const light = chosen.get(keyOf(slot, "light"));
    const dark = chosen.get(keyOf(slot, "dark"));
    if (light === undefined) {
      if (dark !== undefined) {
        issues.push({
          pointer: `/logos/${slot}/light`,
          message: `the ${slot} logo has a dark file and no light one: a dark file left out follows the light one, never the reverse`,
        });
      }
      continue;
    }
    logo[slot] = dark === undefined ? { light } : { light, dark };
  }
  return Object.keys(logo).length === 0 ? undefined : logo;
}

function designLogoPaths(logo: DesignLogo | undefined): string[] {
  return LOGO_SLOTS.flatMap((slot) =>
    LOGO_MODES.flatMap((mode) => logo?.[slot]?.[mode] ?? []),
  );
}

function sanitizedWarnings(files: StagedFile[]): OpWarning[] {
  return files
    .filter((file) => file.logo.hadActiveContent)
    .map((file) => ({
      code: "svg_sanitized",
      message: `The ${file.logo.mode} logo (${file.slots.join(", ")}) held scripts, event handlers or references to other files: they were taken out of the saved SVG.`,
    }));
}

/**
 * Stages a save of the logos into the design directory, the one place the
 * builder writes them. Each upload, and each file copied from the layer's
 * `public/`, is checked (format, 512 KiB, the e-mail slot's PNG or JPEG), an
 * SVG sanitized, and written to `brand/<slot>-<mode>-<hash>.<extension>`, the
 * hash being the first 8 hex digits of the SHA-256 of the bytes written; one
 * file serves every slot of the save sent the same bytes. Writes nothing.
 */
export function stageDesignLogos(change: DesignLogoChange): StagedDesignLogos {
  const staging = new LogoStaging(change);
  staging.chooseRequestedPaths(staging.stageUploads());
  const issues = [...staging.issues];
  const logo = assembleLogo(change.alt, staging.chosen, issues);
  if (issues.length > 0) {
    return { logo, writes: [], removals: [], warnings: [], issues };
  }
  const kept = new Set(designLogoPaths(logo));
  return {
    logo,
    writes: staging.files
      .map((file) => ({
        filePath: path.join(change.designDirectory, file.path),
        bytes: file.logo.bytes,
      }))
      .filter((write) => !readFile(write.filePath)?.equals(write.bytes)),
    removals: [...new Set(designLogoPaths(change.current))]
      .filter(
        (logoPath) => OWNED_DESIGN_LOGO.test(logoPath) && !kept.has(logoPath),
      )
      .map((logoPath) => path.join(change.designDirectory, logoPath)),
    warnings: sanitizedWarnings(staging.files),
    issues,
  };
}

/** A project whose layer's app config may hold the logos an earlier builder wrote. */
export interface LogoMigration {
  /** The layer's app config, edited in memory. */
  appConfig: SourceFile;
  /** Absolute path of the layer's `public/`. */
  publicDirectory: string;
  designDirectory: string;
  /** `brand.logo` of the design before the migration. */
  current: DesignLogo | undefined;
}

function unchanged(
  current: DesignLogo | undefined,
  warnings: OpWarning[],
): StagedDesignLogos {
  return { logo: current, writes: [], removals: [], warnings, issues: [] };
}

function leftInPublic(
  legacy: LogoPaths,
  logo: DesignLogo | undefined,
): OpWarning[] {
  const copies = new Map<string, string>();
  for (const slot of LOGO_SLOTS) {
    for (const mode of LOGO_MODES) {
      const from = legacy[slot]?.[mode];
      const to = logo?.[slot]?.[mode];
      if (from !== undefined && to !== undefined && !copies.has(from)) {
        copies.set(from, to);
      }
    }
  }
  return [...copies].map(([from, to]) => ({
    code: "logo_left_in_public",
    message: `public${from} stays where it was: the design holds its copy, ${to}. Delete it once nothing else serves it.`,
  }));
}

/**
 * Stages the move of the logos an earlier builder wrote into the layer's app
 * config (`branding.logo`, string literals naming files of `public/`) into the
 * design directory: each slot the app config sets replaces the design's, its
 * files copied into `brand/`, and `branding.logo.alt` becomes the design's
 * alt. `branding.logo` leaves the app config, in memory; the files stay in
 * `public/`, each named in a warning. An app config that sets `branding.logo`
 * in code is left alone, with a warning. Nothing is written.
 */
export function stageLogoMigration(
  migration: LogoMigration,
): StagedDesignLogos {
  const { appConfig, current } = migration;
  const legacy = readLegacyLogo(appConfig);
  if (legacy === undefined) {
    return unchanged(current, []);
  }
  if (isString(legacy)) {
    return unchanged(current, [
      {
        code: "logo_set_in_code",
        message: `The app config's branding.logo stays: ${legacy}. Move its logos into design/ by hand.`,
      },
    ]);
  }
  const logos: LogoPaths = {};
  for (const slot of LOGO_SLOTS) {
    const files = { ...current?.[slot], ...legacy.logos[slot] };
    if (Object.keys(files).length > 0) {
      logos[slot] = files;
    }
  }
  const staged = stageDesignLogos({
    designDirectory: migration.designDirectory,
    current,
    logos,
    uploads: [],
    alt: legacy.alt ?? current?.alt,
    publicDirectory: migration.publicDirectory,
  });
  if (staged.issues.length > 0) {
    return staged;
  }
  removeLegacyLogo(appConfig);
  return {
    ...staged,
    warnings: [...staged.warnings, ...leftInPublic(legacy.logos, staged.logo)],
  };
}
