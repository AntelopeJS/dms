import { createHash } from "node:crypto";
import path from "node:path";
import type { LogoSlot, ThemeLogos } from "@antelopejs/interface-dms-builder";
import { isPng, isWebp, startsWith } from "../../../utils/image-signatures";
import { isString } from "./scalar-guards";
import {
  buildsFileName,
  LOGO_SLOTS,
  logoPaths,
  slotAccepts,
} from "./theme-app-config";
import type { ReachedStrings } from "./theme-config-imports";
import { THEME_MODES } from "./theme-stylesheet";
import { sanitizeSvg } from "./theme-svg";

/**
 * The folder of the layer's `public/` that holds the fonts the builder hosts,
 * and the logos an earlier builder wrote there.
 */
export const BRANDING_DIRECTORY = "branding";
/** Served as static files by the frontend; relative to the theme root. */
export const PUBLIC_DIRECTORY = "public";

const MAX_LOGO_BYTES = 512 * 1024;
const HASH_LENGTH = 8;
const JPEG_SIGNATURE = Buffer.from([0xff, 0xd8, 0xff]);
const ICO_SIGNATURE = Buffer.from([0x00, 0x00, 0x01, 0x00]);
const SVG_ROOT = /<svg[\s>]/i;

interface LogoFormat {
  extension: string;
  matches: (bytes: Buffer) => boolean;
}

function isSvg(bytes: Buffer): boolean {
  return SVG_ROOT.test(bytes.toString("utf8"));
}

function isIcon(bytes: Buffer): boolean {
  return startsWith(bytes, ICO_SIGNATURE);
}

const LOGO_FORMATS = new Map<string, LogoFormat>([
  ["image/svg+xml", { extension: "svg", matches: isSvg }],
  [
    "image/png",
    {
      extension: "png",
      matches: isPng,
    },
  ],
  [
    "image/jpeg",
    {
      extension: "jpg",
      matches: (bytes) => startsWith(bytes, JPEG_SIGNATURE),
    },
  ],
  ["image/webp", { extension: "webp", matches: isWebp }],
  ["image/x-icon", { extension: "ico", matches: isIcon }],
  ["image/vnd.microsoft.icon", { extension: "ico", matches: isIcon }],
]);

/** The extensions the builder names its logo files with. */
export const LOGO_EXTENSIONS = [
  ...new Set([...LOGO_FORMATS.values()].map((format) => format.extension)),
];

/** A builder-named logo file: `<slot>-<mode>-<hash>.<extension>`. */
export const OWNED_LOGO_NAME = `(?:${LOGO_SLOTS.join("|")})-(?:${THEME_MODES.join("|")})-[0-9a-f]{${HASH_LENGTH}}\\.(?:${LOGO_EXTENSIONS.join("|")})`;

/**
 * Matches the public paths an earlier builder gave its uploads. Only matching
 * files are ever deleted: a file the author put in `public/` by hand is not
 * the builder's to remove.
 */
const OWNED_ASSET = new RegExp(`^/${BRANDING_DIRECTORY}/${OWNED_LOGO_NAME}$`);

/** The content type of a logo file read from disk, by its extension. */
export function logoContentType(filePath: string): string | undefined {
  const extension = path.extname(filePath).slice(1).toLowerCase();
  const written = extension === "jpeg" ? "jpg" : extension;
  return [...LOGO_FORMATS].find(
    ([, format]) => format.extension === written,
  )?.[0];
}

/** A logo file sent or read for one slot in one mode. */
export interface LogoFile {
  slot: string;
  mode: string;
  contentType: string;
  bytes: Buffer;
}

/** A logo file checked and named after its content, ready to be written. */
export interface CheckedLogo {
  slot: LogoSlot;
  /** `<slot>-<mode>-<hash>.<extension>`, the hash of the bytes written. */
  fileName: string;
  bytes: Buffer;
  hadActiveContent: boolean;
}

function slotOf(name: string): LogoSlot | undefined {
  return LOGO_SLOTS.find((slot) => slot === name);
}

function formatProblem(
  slot: LogoSlot,
  { contentType, bytes }: LogoFile,
): string | undefined {
  const format = LOGO_FORMATS.get(contentType);
  if (!format) {
    return `${contentType} is not an accepted logo format (SVG, PNG, JPEG, WebP or ICO)`;
  }
  if (bytes.length === 0 || bytes.length > MAX_LOGO_BYTES) {
    return `a logo must hold between 1 byte and ${MAX_LOGO_BYTES / 1024} KiB`;
  }
  if (!slotAccepts(slot, format.extension)) {
    return `the ${slot} logo must be a PNG or a JPEG: mail clients show no other image`;
  }
  return format.matches(bytes)
    ? undefined
    : `the file is not a ${format.extension.toUpperCase()} image`;
}

/**
 * An SVG sanitized (its file name hashes these bytes), any other format
 * unchanged. Returns the sanitizer's reason when the sanitized SVG is empty or
 * not one well-formed `<svg>`.
 */
function bytesToWrite(
  bytes: Buffer,
  extension: string,
): { bytes: Buffer; hadActiveContent: boolean } | string {
  if (extension !== "svg") {
    return { bytes, hadActiveContent: false };
  }
  const { svg, hadActiveContent, invalidReason } = sanitizeSvg(
    bytes.toString("utf8"),
  );
  return invalidReason ?? { bytes: Buffer.from(svg, "utf8"), hadActiveContent };
}

/**
 * Checks a logo file and names it after its content, so a new logo gets a new
 * URL: no browser or CDN keeps serving the old one under the path the design
 * points at. Returns why it cannot be written otherwise.
 */
export function checkLogo(file: LogoFile): CheckedLogo | string {
  const slot = slotOf(file.slot);
  if (!slot || !THEME_MODES.some((mode) => mode === file.mode)) {
    return `${file.slot} ${file.mode} is not a logo slot and mode`;
  }
  const problem = formatProblem(slot, file);
  if (problem) {
    return problem;
  }
  const extension = LOGO_FORMATS.get(file.contentType)?.extension ?? "";
  const content = bytesToWrite(file.bytes, extension);
  if (isString(content)) {
    return content;
  }
  const hash = createHash("sha256").update(content.bytes).digest("hex");
  return {
    slot,
    fileName: `${file.slot}-${file.mode}-${hash.slice(0, HASH_LENGTH)}.${extension}`,
    ...content,
  };
}

/**
 * Absolute paths of builder-named logo files the previous logos used and whose
 * file name no string the saved app config reaches contains or can build: a
 * slot may reach a file through a constant the logos do not read, in the app
 * config or a file it imports, or through a path it builds at runtime around
 * that file name or out of its parts.
 */
export function orphanedAssets(
  publicDirectory: string,
  previousLogos: ThemeLogos,
  { literals, builtFileNames }: ReachedStrings,
): string[] {
  const texts = [...literals];
  const reaches = (fileName: string): boolean =>
    texts.some((text) => text.includes(fileName)) ||
    builtFileNames.some((built) => buildsFileName(built, fileName));
  return [...new Set(logoPaths(previousLogos))]
    .filter(
      (publicPath) =>
        OWNED_ASSET.test(publicPath) &&
        !reaches(path.posix.basename(publicPath)),
    )
    .map((publicPath) => path.join(publicDirectory, publicPath));
}
