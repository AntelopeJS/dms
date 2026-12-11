import fs from "node:fs";
import path from "node:path";
import {
  type DesignSource,
  FONT_SUBSET_NAMES,
  type FontSubset,
  HOSTED_FONTS,
  type HostedFont,
} from "@antelopejs/dms-design";
import { FONT_DIRECTORY } from "./design-system-files";
import { isString } from "./scalar-guards";

export { FONT_DIRECTORY };

const FONT_PACKAGES_URL = "https://cdn.jsdelivr.net/npm/@fontsource-variable";

const FONT_STYLES = ["normal", "italic"] as const;
type FontStyle = (typeof FONT_STYLES)[number];

export const OWNED_FONT_FILE =
  /^[a-z0-9]+(?:-[a-z0-9]+)*-\d+\.\d+\.\d+-(?:(?:latin|latin-ext)-wght-(?:normal|italic)\.woff2|OFL\.txt)$/;

const WOFF2_SIGNATURE = Buffer.from("wOF2");
const MAX_FACE_BYTES = 2 * 1024 * 1024;
const MAX_LICENSE_BYTES = 64 * 1024;
/** Every license Fontsource ships with an OFL font says so. */
const OFL_NAME = "SIL Open Font License";
const DOWNLOAD_TIMEOUT_MS = 20_000;

interface FontFile {
  font: HostedFont;
  filePath: string;
  sourceUrl: string;
  problemOf: (bytes: Buffer) => string | undefined;
}

export interface DownloadedFontFile {
  filePath: string;
  bytes: Buffer;
}

function leadingFamily(stack: readonly string[]): string[] {
  return stack.slice(0, 1).map((family) => family.toLowerCase());
}

export function hostedFontsOf(project: DesignSource | undefined): HostedFont[] {
  const families = new Set(
    (project?.layers ?? []).flatMap((layer) =>
      layer.tokens.flatMap(({ value }) =>
        value.kind === "literal" && value.type === "fontFamily"
          ? leadingFamily(value.literal)
          : [],
      ),
    ),
  );
  return HOSTED_FONTS.filter((font) => families.has(font.family.toLowerCase()));
}

function stylesOf(font: HostedFont): FontStyle[] {
  return font.italic ? [...FONT_STYLES] : ["normal"];
}

function subsets(): FontSubset[] {
  return [...FONT_SUBSET_NAMES];
}

function fileStem(font: HostedFont): string {
  return `${font.packageName}-${font.version}`;
}

function packageUrl(font: HostedFont): string {
  return `${FONT_PACKAGES_URL}/${font.packageName}@${font.version}`;
}

function faceFileName(
  font: HostedFont,
  subset: FontSubset,
  style: FontStyle,
): string {
  return `${fileStem(font)}-${subset}-wght-${style}.woff2`;
}

function fontDirectory(designDirectory: string): string {
  return path.join(designDirectory, FONT_DIRECTORY);
}

export function faceProblem(bytes: Buffer): string | undefined {
  if (bytes.length === 0 || bytes.length > MAX_FACE_BYTES) {
    return `holds ${bytes.length} bytes, not between 1 byte and ${MAX_FACE_BYTES / 1024 / 1024} MiB`;
  }
  return bytes.subarray(0, WOFF2_SIGNATURE.length).equals(WOFF2_SIGNATURE)
    ? undefined
    : "is not a WOFF2 font";
}

export function licenseProblem(bytes: Buffer): string | undefined {
  return bytes.length <= MAX_LICENSE_BYTES &&
    bytes.toString("utf8").includes(OFL_NAME)
    ? undefined
    : `is not the ${OFL_NAME} the font should come with`;
}

export function ownedFontFileProblem(
  name: string,
  bytes: Buffer,
): string | undefined {
  return name.endsWith(".woff2") ? faceProblem(bytes) : licenseProblem(bytes);
}

function fontFiles(fonts: HostedFont[], designDirectory: string): FontFile[] {
  const directory = fontDirectory(designDirectory);
  return fonts.flatMap((font) => [
    ...stylesOf(font).flatMap((style) =>
      subsets().map((subset): FontFile => ({
        font,
        filePath: path.join(directory, faceFileName(font, subset, style)),
        sourceUrl: `${packageUrl(font)}/files/${font.packageName}-${subset}-wght-${style}.woff2`,
        problemOf: faceProblem,
      })),
    ),
    {
      font,
      filePath: path.join(directory, `${fileStem(font)}-OFL.txt`),
      sourceUrl: `${packageUrl(font)}/LICENSE`,
      problemOf: licenseProblem,
    },
  ]);
}

export function httpFailure(status: number): string {
  return `HTTP ${status}`;
}

async function boundedBody(
  response: Response,
  maxBytes: number,
): Promise<Buffer | string> {
  const chunks: Uint8Array[] = [];
  let length = 0;
  for await (const chunk of response.body ?? []) {
    length += chunk.byteLength;
    if (length > maxBytes) return `more than ${maxBytes} bytes`;
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

/** Downloads a file of at most `maxBytes`, following no redirect, until its own timeout or `signal`; answers its bytes, or why it could not. */
export async function download(
  url: string,
  {
    headers,
    maxBytes = MAX_FACE_BYTES,
    signal,
  }: {
    headers?: Record<string, string>;
    maxBytes?: number;
    signal?: AbortSignal;
  } = {},
): Promise<Buffer | string> {
  const timeout = AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS);
  try {
    const response = await fetch(url, {
      headers,
      redirect: "error",
      signal:
        signal === undefined ? timeout : AbortSignal.any([timeout, signal]),
    });
    return response.ok
      ? await boundedBody(response, maxBytes)
      : httpFailure(response.status);
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
}

export async function downloadMissingFontFiles(
  fonts: HostedFont[],
  designDirectory: string,
  provided: ReadonlySet<string> = new Set(),
): Promise<DownloadedFontFile[] | string> {
  const missing = fontFiles(fonts, designDirectory).filter(
    (file) => !fs.existsSync(file.filePath) && !provided.has(file.filePath),
  );
  const results = await Promise.all(
    missing.map(async (file) => {
      const bytesOrReason = await download(file.sourceUrl);
      if (isString(bytesOrReason)) {
        return fontFailure(
          file,
          `could not be downloaded from ${new URL(file.sourceUrl).host} (${bytesOrReason})`,
        );
      }
      const problem = file.problemOf(bytesOrReason);
      return problem
        ? fontFailure(file, problem)
        : { filePath: file.filePath, bytes: bytesOrReason };
    }),
  );
  const failure = results.find(isString);
  if (failure !== undefined) {
    return failure;
  }
  return results.filter(
    (result): result is DownloadedFontFile => !isString(result),
  );
}

function fontFailure(
  file: { font: HostedFont; sourceUrl: string },
  problem: string,
): string {
  return `${file.font.family}: ${path.basename(file.sourceUrl)} ${problem}. Update the design again once the network is back, or pick another font`;
}

export function orphanedFontFiles(
  fonts: HostedFont[],
  designDirectory: string,
): string[] {
  const directory = fontDirectory(designDirectory);
  if (!fs.existsSync(directory)) {
    return [];
  }
  const kept = new Set(
    fontFiles(fonts, designDirectory).map((file) => file.filePath),
  );
  return fs
    .readdirSync(directory)
    .filter((name) => OWNED_FONT_FILE.test(name))
    .map((name) => path.join(directory, name))
    .filter((filePath) => !kept.has(filePath));
}
