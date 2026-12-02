import fs from "node:fs";
import path from "node:path";
import {
  type DesignEnvelope,
  DesignError,
  readDesign,
  THEME_FILE,
} from "@antelopejs/dms-design";
import type {
  ConfigObject,
  ConfigValue,
  LogoPathsByMode,
  LogoSlot,
  LogoUpload,
  OpWarning,
  ThemeLogos,
  ThemeMode,
  ValidationIssue,
} from "@antelopejs/interface-dms-builder";
import type { SourceFile } from "ts-morph";
import { z } from "zod";
import { isLiteralObject } from "./guards";
import { isString } from "./scalar-guards";
import {
  LOGO_SLOTS,
  type LogoKey,
  logoKeysHeldInCode,
  readLogos,
  removeLogoLiterals,
  slotAccepts,
} from "./theme-app-config";
import {
  checkLogo,
  type CheckedLogo,
  type LogoFile,
  logoContentType,
  orphanedAssets,
  OWNED_LOGO_NAME,
} from "./theme-assets";
import { reachableStrings } from "./theme-config-imports";
import { THEME_MODES } from "./theme-stylesheet";

/** The folder of a project, beside its sources, that holds its design system. */
export const DESIGN_DIRECTORY = "design";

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
  logos: ThemeLogos;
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
 * (`designThemeText`) in one batch of its own, and writes nothing when
 * `issues` holds any.
 */
export interface StagedDesignLogos {
  /** `brand.logo` after the save, undefined when it sets no slot and no alt. */
  logo: DesignLogo | undefined;
  /** The logo files `logo` names that the design directory lacks or holds with other bytes. */
  writes: StagedWrite[];
  /** Absolute paths of builder-named files no longer used: those of `brand/` that `current` used and `logo` does not, and, after a migration, those of the layer's `public/branding`. */
  removals: string[];
  warnings: OpWarning[];
  /** Why the save cannot be written, each at its pointer in the draft (`/logos/<slot>/<mode>`, `/uploads/<index>`). */
  issues: ValidationIssue[];
}

/** A slot and a mode, as `default.light`. */
type SlotMode = `${LogoSlot}.${ThemeMode}`;

interface StagedFile {
  path: string;
  logo: CheckedLogo;
  mode: ThemeMode;
  slots: LogoSlot[];
}

interface CheckedUpload {
  slot: LogoSlot;
  mode: ThemeMode;
  logo: CheckedLogo;
}

function keyOf(slot: LogoSlot, mode: ThemeMode): SlotMode {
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

class LogoStaging {
  readonly issues: ValidationIssue[] = [];
  readonly files: StagedFile[] = [];
  /** The path in the design directory each slot and mode gets. */
  readonly chosen = new Map<SlotMode, string>();

  constructor(private readonly change: DesignLogoChange) {}

  stage({ slot, mode, logo }: CheckedUpload): void {
    const twin = this.files.find(
      (file) =>
        path.extname(file.path) === path.extname(logo.fileName) &&
        file.logo.bytes.equals(logo.bytes),
    );
    if (twin) {
      twin.slots.push(slot);
      this.chosen.set(keyOf(slot, mode), twin.path);
      return;
    }
    const file = {
      path: `${BRAND_DIRECTORY}/${logo.fileName}`,
      logo,
      mode,
      slots: [slot],
    };
    this.files.push(file);
    this.chosen.set(keyOf(slot, mode), file.path);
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
    const last = new Map<SlotMode, CheckedUpload>();
    this.change.uploads.forEach((upload, index) => {
      const logo = this.check(`/uploads/${index}`, {
        ...upload,
        bytes: Buffer.from(upload.base64Content, "base64"),
      });
      if (logo) {
        last.set(keyOf(logo.slot, upload.mode), {
          slot: logo.slot,
          mode: upload.mode,
          logo,
        });
      }
    });
    for (const upload of last.values()) {
      this.stage(upload);
    }
    return new Set(last.keys());
  }

  choosePath(slot: LogoSlot, mode: ThemeMode, value: string): void {
    const pointer = `/logos/${slot}/${mode}`;
    const { designDirectory, publicDirectory } = this.change;
    if (isDesignPath(value)) {
      if (!isFile(path.join(designDirectory, value))) {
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
      this.stage({ slot, mode, logo });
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
        const knownMode = THEME_MODES.find((known) => known === mode);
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
  change: DesignLogoChange,
  chosen: Map<SlotMode, string>,
  issues: ValidationIssue[],
): DesignLogo | undefined {
  const logo: DesignLogo = change.alt === undefined ? {} : { alt: change.alt };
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
    THEME_MODES.flatMap((mode) => logo?.[slot]?.[mode] ?? []),
  );
}

function sanitizedWarnings(files: StagedFile[]): OpWarning[] {
  return files
    .filter((file) => file.logo.hadActiveContent)
    .map((file) => ({
      code: "svg_sanitized",
      message: `The ${file.mode} logo (${file.slots.join(", ")}) held scripts, event handlers or references to other files: they were taken out of the saved SVG.`,
    }));
}

/**
 * Stages a save of the logos into the design directory, the one place the
 * builder writes them: each upload and each file copied from `public/` is
 * checked (format, 512 KiB, the e-mail slot's PNG or JPEG), an SVG sanitized,
 * and written to `brand/<slot>-<mode>-<hash>.<extension>`, the hash being the
 * first 8 hex digits of the SHA-256 of the bytes written; one file serves
 * every slot of the save sent the same bytes. Writes nothing.
 */
export function stageDesignLogos(change: DesignLogoChange): StagedDesignLogos {
  const staging = new LogoStaging(change);
  staging.chooseRequestedPaths(staging.stageUploads());
  const issues = [...staging.issues];
  const logo = assembleLogo(change, staging.chosen, issues);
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

/** A draft's logos, split between the design directory and the slots the layer's app config holds in code. */
export interface DraftLogoSplit {
  /** The draft's logos of every slot the app config leaves to the design. */
  logos: ThemeLogos;
  /** The literal paths of the slots held in code that the draft keeps as the app config reads them: they stay there. */
  kept: ThemeLogos;
  /** The keys held in code of each slot the draft changes or uploads to: a save cannot change them, since the app config is merged over the DMS's. */
  conflicts: LogoKey[];
}

function slotsHeldInCode(appConfig: SourceFile): Map<LogoSlot, LogoKey[]> {
  const held = new Map<LogoSlot, LogoKey[]>();
  for (const key of logoKeysHeldInCode(appConfig)) {
    held.set(key.slot, [...(held.get(key.slot) ?? []), key]);
  }
  return held;
}

/**
 * Splits a draft's logos by where they live: a slot the layer's app config
 * holds in code, even one mode of it, stays in the app config, which the
 * builder never writes a logo into; every other slot goes to the design.
 */
export function splitDraftLogos(
  appConfig: SourceFile,
  logos: ThemeLogos,
  uploads: readonly LogoUpload[],
): DraftLogoSplit {
  const held = slotsHeldInCode(appConfig);
  const read = readLogos(appConfig);
  const design: Record<string, LogoPathsByMode | undefined> = {};
  const kept: ThemeLogos = {};
  const conflicts = new Set<LogoKey>();
  for (const [slot, pathsByMode] of Object.entries(logos)) {
    const knownSlot = LOGO_SLOTS.find((known) => known === slot);
    const heldKeys = knownSlot && held.get(knownSlot);
    if (!knownSlot || !heldKeys) {
      design[slot] = pathsByMode;
      continue;
    }
    const asRead = new Map(Object.entries(read[knownSlot] ?? {}));
    const changed = Object.entries(pathsByMode ?? {}).some(
      ([mode, value]) => asRead.get(mode) !== value,
    );
    if (changed) {
      heldKeys.forEach((key) => conflicts.add(key));
    } else {
      kept[knownSlot] = pathsByMode;
    }
  }
  for (const upload of uploads) {
    held.get(upload.slot)?.forEach((key) => conflicts.add(key));
  }
  return { logos: design, kept, conflicts: [...conflicts] };
}

/** The logos an earlier builder wrote into the layer's app config, staged out of it. */
export interface StagedLegacyLogos {
  /** The paths `branding.logo` set as string literals before the save, public paths of the layer. */
  logos: ThemeLogos;
  /** Absolute paths of the builder-named files of the layer's `public/branding` nothing reaches once the literals are gone. */
  removals: string[];
}

/**
 * Takes the logo paths an earlier builder wrote out of the layer's app
 * config, in memory, but those `kept` names: the caller writes the file's new
 * text in its own batch. A save that keeps one passes it in `logos` to
 * `stageDesignLogos` with the layer's `public/`, which copies its file into
 * the design directory.
 */
export function stageLegacyLogos(
  appConfig: SourceFile,
  publicDirectory: string,
  kept: ThemeLogos,
): StagedLegacyLogos {
  const logos = readLogos(appConfig);
  removeLogoLiterals(appConfig, kept);
  return {
    logos,
    removals: orphanedAssets(
      publicDirectory,
      logos,
      reachableStrings(appConfig),
    ),
  };
}

/**
 * The logo the dashboard shows for each slot and mode the layer's app config
 * or the design sets: the app config's literal path over the design's, since
 * the layer's app config is merged over the DMS's.
 */
export function shownLogos(
  design: DesignLogo | undefined,
  legacy: ThemeLogos,
): ThemeLogos {
  const logos: ThemeLogos = {};
  for (const slot of LOGO_SLOTS) {
    const files = { ...design?.[slot], ...legacy[slot] };
    if (Object.keys(files).length > 0) {
      logos[slot] = files;
    }
  }
  return logos;
}

/** A project whose layer's app config may hold logos an earlier builder wrote. */
export interface LogoMigration {
  /** The layer's app config, edited in memory. */
  appConfig: SourceFile;
  /** Absolute path of the layer's `public/`. */
  publicDirectory: string;
  designDirectory: string;
  /** `brand.logo` of the design before the migration. */
  current: DesignLogo | undefined;
}

/**
 * Stages the move of the logos an earlier builder wrote into the layer's app
 * config (`branding.logo` literals, files in `public/`) into the design
 * directory, over its own: each slot the app config leaves to the design gets
 * the logo the dashboard shows today. A slot the app config holds in code
 * stays there. The app config is edited in memory; nothing is written.
 */
export function stageLogoMigration(
  migration: LogoMigration,
): StagedDesignLogos {
  const { appConfig, current } = migration;
  const held = slotsHeldInCode(appConfig);
  const read = readLogos(appConfig);
  const logos: ThemeLogos = {};
  const kept: ThemeLogos = {};
  for (const slot of LOGO_SLOTS) {
    const files = held.has(slot)
      ? { ...current?.[slot] }
      : { ...current?.[slot], ...read[slot] };
    if (held.has(slot)) {
      kept[slot] = read[slot];
    }
    if (Object.keys(files).length > 0) {
      logos[slot] = files;
    }
  }
  const legacy = stageLegacyLogos(appConfig, migration.publicDirectory, kept);
  const staged = stageDesignLogos({
    designDirectory: migration.designDirectory,
    current,
    logos,
    uploads: [],
    alt: current?.alt,
    publicDirectory: migration.publicDirectory,
  });
  return staged.issues.length > 0
    ? staged
    : { ...staged, removals: [...staged.removals, ...legacy.removals] };
}

/** A project's `design/theme.json`, as a save of its logos reads and rewrites it. */
export interface DesignTheme {
  /** Absolute path of the file. */
  filePath: string;
  /** Its text, undefined when the design directory has no `theme.json`. */
  text: string | undefined;
  /** Its JSON, empty when there is no file. */
  document: ConfigObject;
  /** `brand.logo` as the dashboard reads it. */
  logo: DesignLogo | undefined;
}

const JSON_OBJECT = z.record(z.string(), z.json());

/**
 * Reads the design system of `designDirectory` as the dashboard compiles it.
 * Returns why it cannot be read: a save would then write a logo the dashboard
 * never shows.
 */
export function readDesignTheme(designDirectory: string): DesignTheme | string {
  const filePath = path.join(designDirectory, THEME_FILE);
  const name = path.join(path.basename(designDirectory), THEME_FILE);
  let logo: DesignLogo | undefined;
  try {
    logo = readDesign(designDirectory)?.envelope.brand?.logo;
  } catch (error) {
    if (error instanceof DesignError) {
      return `${name} is not a design system the dashboard can read: ${error.message}`;
    }
    throw error;
  }
  const text = isFile(filePath) ? fs.readFileSync(filePath, "utf8") : undefined;
  const parsed: unknown = text === undefined ? {} : JSON.parse(text);
  const document = JSON_OBJECT.safeParse(parsed);
  return document.success
    ? { filePath, text, document: document.data, logo }
    : `${name} is not a JSON object`;
}

/** `record` with `key` set to `value` in its place, or without `key` when `value` is undefined or an empty object. */
function withEntry(
  record: ConfigObject,
  key: string,
  value: ConfigValue,
): ConfigObject {
  const isEmpty =
    value === undefined ||
    (isLiteralObject(value) && Object.keys(value).length === 0);
  return isEmpty
    ? Object.fromEntries(
        Object.entries(record).filter(([name]) => name !== key),
      )
    : { ...record, [key]: value };
}

/**
 * The text of `theme.json` with `brand.logo` set to `logo`, the rest as it
 * was, or undefined when that changes nothing: neither a new file for a design
 * without a logo, nor a rewrite of a file whose logo is already `logo`.
 */
export function designThemeText(
  theme: DesignTheme,
  logo: DesignLogo | undefined,
): string | undefined {
  const brand = isLiteralObject(theme.document.brand)
    ? theme.document.brand
    : {};
  if (JSON.stringify(brand.logo) === JSON.stringify(logo)) {
    return undefined;
  }
  const next = withEntry(
    theme.document,
    "brand",
    withEntry(brand, "logo", logo),
  );
  return `${JSON.stringify(next, null, 2)}\n`;
}
