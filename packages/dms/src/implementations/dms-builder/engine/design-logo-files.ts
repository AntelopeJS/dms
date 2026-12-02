import { createHash } from "node:crypto";
import path from "node:path";
import type { LogoSlot, LogoUpload } from "@antelopejs/interface-dms-builder";
import { isPng, isWebp, startsWith } from "../../../utils/image-signatures";
import { isString } from "./scalar-guards";
import { sanitizeSvg } from "./theme-svg";

/** A color mode a logo slot has a file for. */
export type LogoMode = LogoUpload["mode"];

/** The places the dashboard draws a logo. */
export const LOGO_SLOTS: readonly LogoSlot[] = [
  "default",
  "collapsed",
  "email",
  "favicon",
];

/** The color modes a logo slot has a file for, light first. */
export const LOGO_MODES: readonly LogoMode[] = ["light", "dark"];

const MAX_LOGO_BYTES = 512 * 1024;
const HASH_LENGTH = 8;
const JPEG_SIGNATURE = Buffer.from([0xff, 0xd8, 0xff]);
const ICO_SIGNATURE = Buffer.from([0x00, 0x00, 0x01, 0x00]);
const SVG_ROOT = /<svg[\s>]/i;

interface LogoFormat {
  extension: string;
  matches: (bytes: Buffer) => boolean;
}

const LOGO_FORMATS = new Map<string, LogoFormat>([
  [
    "image/svg+xml",
    {
      extension: "svg",
      matches: (bytes) => SVG_ROOT.test(bytes.toString("utf8")),
    },
  ],
  ["image/png", { extension: "png", matches: isPng }],
  [
    "image/jpeg",
    {
      extension: "jpg",
      matches: (bytes) => startsWith(bytes, JPEG_SIGNATURE),
    },
  ],
  ["image/webp", { extension: "webp", matches: isWebp }],
  [
    "image/x-icon",
    { extension: "ico", matches: (bytes) => startsWith(bytes, ICO_SIGNATURE) },
  ],
  [
    "image/vnd.microsoft.icon",
    { extension: "ico", matches: (bytes) => startsWith(bytes, ICO_SIGNATURE) },
  ],
]);

const LOGO_EXTENSIONS = [
  ...new Set([...LOGO_FORMATS.values()].map((format) => format.extension)),
];

/** The name the builder gives a logo file: `<slot>-<mode>-<hash>.<extension>`. */
export const OWNED_LOGO_NAME = `(?:${LOGO_SLOTS.join("|")})-(?:${LOGO_MODES.join("|")})-[0-9a-f]{${HASH_LENGTH}}\\.(?:${LOGO_EXTENSIONS.join("|")})`;

/**
 * Whether a slot takes a file of this extension. The e-mail logo must be a
 * PNG or a JPEG: Gmail and Outlook show no SVG, WebP or ICO.
 */
export function slotAccepts(slot: LogoSlot, extension: string): boolean {
  return (
    slot !== "email" || ["png", "jpg", "jpeg"].includes(extension.toLowerCase())
  );
}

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
  mode: LogoMode;
  /** `<slot>-<mode>-<hash>.<extension>`, the hash of the bytes written. */
  fileName: string;
  bytes: Buffer;
  /** Whether sanitizing took scripts, handlers or outside references out of an SVG. */
  hadActiveContent: boolean;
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
 * The bytes to write: an SVG sanitized, any other format unchanged. Returns
 * the sanitizer's reason when the sanitized SVG is empty or not one
 * well-formed `<svg>`.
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
 * Checks a logo file (format, 512 KiB, the e-mail slot's PNG or JPEG),
 * sanitizes an SVG, and names the file after the bytes written, so a new logo
 * gets a new URL: no browser or CDN keeps serving the old one. Returns why it
 * cannot be written otherwise.
 */
export function checkLogo(file: LogoFile): CheckedLogo | string {
  const slot = LOGO_SLOTS.find((known) => known === file.slot);
  const mode = LOGO_MODES.find((known) => known === file.mode);
  if (!slot || !mode) {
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
    mode,
    fileName: `${slot}-${mode}-${hash.slice(0, HASH_LENGTH)}.${extension}`,
    ...content,
  };
}
