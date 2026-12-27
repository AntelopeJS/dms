import fs from "node:fs";
import path from "node:path";
import {
  type DesignSource,
  DEVICE_FONT_FAMILIES,
  type FontCategory,
  FONT_SUBSET_NAMES,
  type FontSubset,
  type GoogleFontFace,
  googleFontFace,
  googleFontFileName,
  googleFontLicenseName,
  HOSTED_FONTS,
  isGoogleFontFamilyName,
  type LeadingFontFamily,
  leadingFontFamilies,
} from "@antelopejs/dms-design";
import {
  type DownloadedFontFile,
  download,
  FONT_DIRECTORY,
  faceProblem,
  httpFailure,
  licenseProblem,
} from "./design-fonts";
import { z } from "zod";
import { isString } from "./scalar-guards";

const STYLESHEET_URL = "https://fonts.googleapis.com/css2";
const METADATA_URL = "https://fonts.google.com/metadata/fonts";
const MAX_METADATA_BYTES = 512 * 1024;
const METADATA_PREFIX = ")]}'";
const MAX_FAMILIES = 3;
const DEADLINE_MS = 30_000;
const CATEGORIES = new Map<string, FontCategory>([
  ["Serif", "serif"],
  ["Sans Serif", "sans-serif"],
  ["Display", "sans-serif"],
  ["Monospace", "monospace"],
  ["Handwriting", "cursive"],
]);
const METADATA = z.object({ category: z.string() });
const FACE_HOST = "fonts.gstatic.com";
const LICENSE_URL = "https://raw.githubusercontent.com/google/fonts/main/ofl";
const WEIGHTS = "400;500;600;700";
const WOFF2_BROWSER_AGENT =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";
const MAX_STYLESHEET_BYTES = 256 * 1024;
const MAX_FACES = FONT_SUBSET_NAMES.length * 4;

const FACE_RULE = /\/\*\s*([a-z-]+)\s*\*\/\s*@font-face\s*\{([^}]*)\}/gu;
const FACE_FAMILY = /font-family:\s*'([^']*)';/u;
const FACE_STYLE = /font-style:\s*(\w+);/u;
const FACE_WEIGHT = /font-weight:\s*(\d{3})(?:\s+(\d{3}))?;/u;
const FACE_SOURCE = /src:\s*url\(([^)\s]+)\)\s*format\('woff2'\);/u;

interface FaceSource extends GoogleFontFace {
  readonly url: string;
}

function isFontSubset(name: string): name is FontSubset {
  return FONT_SUBSET_NAMES.some((subset) => subset === name);
}

function familyKey({ path: tokenPath, family }: LeadingFontFamily): string {
  return `${tokenPath}\u0000${family.toLowerCase()}`;
}

function knownFamilies(dms: readonly DesignSource[]): Set<string> {
  const families = dms.flatMap((source) =>
    source.layers.flatMap((layer) =>
      layer.tokens.flatMap(({ value }) =>
        value.kind === "literal" && value.type === "fontFamily"
          ? value.literal
          : [],
      ),
    ),
  );
  return new Set(
    [
      ...families,
      ...HOSTED_FONTS.map((font) => font.family),
      ...DEVICE_FONT_FAMILIES,
    ].map((family) => family.toLowerCase()),
  );
}

function hasFaces(family: string, designDirectory: string): boolean {
  const directory = path.join(designDirectory, FONT_DIRECTORY);
  return (
    fs.existsSync(directory) &&
    fs
      .readdirSync(directory)
      .some((name) => googleFontFace(family, name) !== undefined)
  );
}

/**
 * The families an update asks the builder to fetch from Google Fonts: the
 * leading family a `fontFamily` token takes in this update, unless the DMS
 * ships or hosts it, devices carry it, or its files are already in
 * `design/fonts/`. A token
 * that keeps its family asks for nothing, so a design that names a font only
 * the device has keeps updating.
 */
export function requestedGoogleFamilies(
  before: DesignSource | undefined,
  after: DesignSource | undefined,
  dms: readonly DesignSource[],
  designDirectory: string,
): string[] {
  const kept = new Set(leadingFontFamilies(before).map(familyKey));
  const known = knownFamilies(dms);
  const requested = new Map<string, string>();
  for (const leading of leadingFontFamilies(after)) {
    const key = leading.family.toLowerCase();
    if (!kept.has(familyKey(leading)) && !known.has(key)) {
      requested.set(key, leading.family);
    }
  }
  return [...requested.values()].filter(
    (family) => !hasFaces(family, designDirectory),
  );
}

function faceSourceUrl(text: string): string | undefined {
  try {
    const url = new URL(text);
    return url.protocol === "https:" &&
      url.host === FACE_HOST &&
      url.username === "" &&
      url.password === ""
      ? url.href
      : undefined;
  } catch {
    return undefined;
  }
}

function faceOf(
  family: string,
  subset: FontSubset,
  body: string,
): FaceSource | undefined {
  const [, faceFamily] = FACE_FAMILY.exec(body) ?? [];
  const [, style] = FACE_STYLE.exec(body) ?? [];
  const [, from, to = from] = FACE_WEIGHT.exec(body) ?? [];
  const [, source] = FACE_SOURCE.exec(body) ?? [];
  const url = source === undefined ? undefined : faceSourceUrl(source);
  return faceFamily?.toLowerCase() === family.toLowerCase() &&
    style === "normal" &&
    from !== undefined &&
    url !== undefined
    ? { url, subset, weights: [Number(from), Number(to)] }
    : undefined;
}

function faceSources(
  family: string,
  stylesheet: string,
): FaceSource[] | string {
  const byUrl = new Map<string, FaceSource>();
  for (const [, subset = "", body = ""] of stylesheet.matchAll(FACE_RULE)) {
    if (!isFontSubset(subset)) continue;
    const face = faceOf(family, subset, body);
    if (face === undefined) {
      return `Google Fonts answered a ${subset} face of ${family} that is not an upright WOFF2 file on https://${FACE_HOST}`;
    }
    const known = byUrl.get(face.url)?.weights ?? face.weights;
    byUrl.set(face.url, {
      ...face,
      weights: [
        Math.min(known[0], face.weights[0]),
        Math.max(known[1], face.weights[1]),
      ],
    });
  }
  const faces = [...byUrl.values()];
  if (!faces.some((face) => face.subset === "latin")) {
    return `Google Fonts has no Latin face of ${family}`;
  }
  return faces.length > MAX_FACES
    ? `Google Fonts answered ${faces.length} files for ${family}, more than the ${MAX_FACES} the builder hosts`
    : faces;
}

function stylesheetUrl(family: string): string {
  return `${STYLESHEET_URL}?family=${family.replaceAll(" ", "+")}:wght@${WEIGHTS}&display=swap`;
}

function licenseUrl(family: string): string {
  return `${LICENSE_URL}/${family.toLowerCase().replaceAll(" ", "")}/OFL.txt`;
}

/** A Google Fonts family fetched into `design/fonts/`: its files and the category Google gives it. */
export interface FetchedFamily {
  readonly family: string;
  readonly category: FontCategory;
  readonly files: readonly DownloadedFontFile[];
}

function unknownFamily(family: string): string {
  return `"${family}" is not a Google Fonts family, and the builder hosts no other font: name a Google Fonts family, a font the builder hosts or devices carry, or put this one after one of them`;
}

function networkFailure(family: string, what: string, reason: string): string {
  return `${family}: ${what} (${reason}). Update the design again once the network is back, or pick another font`;
}

function categoryOf(metadata: Buffer): FontCategory {
  const text = metadata.toString("utf8");
  const json = text.startsWith(METADATA_PREFIX)
    ? text.slice(METADATA_PREFIX.length)
    : text;
  try {
    const parsed = METADATA.safeParse(JSON.parse(json));
    return (
      (parsed.success && CATEGORIES.get(parsed.data.category)) || "sans-serif"
    );
  } catch {
    return "sans-serif";
  }
}

async function familyFaces(
  family: string,
  signal: AbortSignal,
): Promise<{ faces: FaceSource[]; category: FontCategory } | string> {
  const [metadata, stylesheet] = await Promise.all([
    download(`${METADATA_URL}/${encodeURIComponent(family)}`, {
      maxBytes: MAX_METADATA_BYTES,
      signal,
    }),
    download(stylesheetUrl(family), {
      headers: { "user-agent": WOFF2_BROWSER_AGENT },
      maxBytes: MAX_STYLESHEET_BYTES,
      signal,
    }),
  ]);
  if (metadata === httpFailure(404) || stylesheet === httpFailure(400)) {
    return unknownFamily(family);
  }
  if (isString(stylesheet)) {
    return networkFailure(
      family,
      "the Google Fonts stylesheet could not be read",
      stylesheet,
    );
  }
  const faces = faceSources(family, stylesheet.toString("utf8"));
  if (isString(faces)) return faces;
  return {
    faces,
    category: isString(metadata) ? "sans-serif" : categoryOf(metadata),
  };
}

async function fetchFamily(
  family: string,
  directory: string,
  signal: AbortSignal,
): Promise<FetchedFamily | string> {
  if (!isGoogleFontFamilyName(family)) {
    return `"${family}" is not a family the builder fetches from Google Fonts: a name of letters, digits and single spaces, at most 64 characters`;
  }
  const found = await familyFaces(family, signal);
  if (isString(found)) return found;
  const license = await download(licenseUrl(family), { signal });
  if (license === httpFailure(404)) {
    return `${family} is not under the SIL Open Font License, so the builder does not host it: pick another font`;
  }
  if (isString(license)) {
    return networkFailure(
      family,
      "its license could not be downloaded",
      license,
    );
  }
  const licenseIssue = licenseProblem(license);
  if (licenseIssue !== undefined)
    return `${family}: its license ${licenseIssue}`;
  const files = await Promise.all(
    found.faces.map(async (face): Promise<DownloadedFontFile | string> => {
      const name = googleFontFileName(family, face);
      const bytes = await download(face.url, { signal });
      if (isString(bytes)) {
        return networkFailure(
          family,
          `${name} could not be downloaded from ${FACE_HOST}`,
          bytes,
        );
      }
      const problem = faceProblem(bytes);
      return problem === undefined
        ? { filePath: path.join(directory, name), bytes }
        : `${family}: ${name} ${problem}`;
    }),
  );
  const refusal = files.find(isString);
  if (refusal !== undefined) return refusal;
  return {
    family,
    category: found.category,
    files: [
      ...files.filter((file): file is DownloadedFontFile => !isString(file)),
      {
        filePath: path.join(directory, googleFontLicenseName(family)),
        bytes: license,
      },
    ],
  };
}

/**
 * Fetches each family from Google Fonts into `design/fonts/`: its Latin and
 * Latin Extended upright faces at the weights the DMS uses, WOFF2 files from
 * fonts.gstatic.com only, its SIL Open Font License, and its category. At
 * most three families, within one deadline for them all. Answers what was
 * fetched, or why the first family that cannot be hosted cannot.
 */
export async function downloadGoogleFonts(
  families: readonly string[],
  designDirectory: string,
  { deadlineMs = DEADLINE_MS }: { deadlineMs?: number } = {},
): Promise<FetchedFamily[] | string> {
  if (families.length > MAX_FAMILIES) {
    return `This update names ${families.length} new fonts the builder would fetch (${families.join(", ")}); it fetches at most ${MAX_FAMILIES} Google Fonts families in one update: set the others in another update`;
  }
  const directory = path.join(designDirectory, FONT_DIRECTORY);
  const deadline = AbortSignal.timeout(deadlineMs);
  const fetched: FetchedFamily[] = [];
  for (const family of families) {
    const answer = await fetchFamily(family, directory, deadline);
    if (deadline.aborted) {
      return `${family}: Google Fonts did not answer within ${deadlineMs / 1000} s. Update the design again later, or pick another font`;
    }
    if (isString(answer)) return answer;
    fetched.push(answer);
  }
  return fetched;
}

function isFileOf(name: string, { family }: LeadingFontFamily): boolean {
  return (
    googleFontFace(family, name) !== undefined ||
    name === googleFontLicenseName(family)
  );
}

/**
 * The files of `design/fonts/` of each family a token names first in `before`
 * and none does in `after`. A family without its license file stays: the
 * builder writes one with each family it fetches.
 */
export function orphanedGoogleFontFiles(
  before: DesignSource | undefined,
  after: DesignSource | undefined,
  designDirectory: string,
): string[] {
  const directory = path.join(designDirectory, FONT_DIRECTORY);
  if (!fs.existsSync(directory)) return [];
  const names = fs.readdirSync(directory);
  const kept = leadingFontFamilies(after);
  const fetched = leadingFontFamilies(before).filter(({ family }) =>
    names.includes(googleFontLicenseName(family)),
  );
  return names
    .filter(
      (name) =>
        fetched.some((leading) => isFileOf(name, leading)) &&
        !kept.some((leading) => isFileOf(name, leading)),
    )
    .map((name) => path.join(directory, name));
}
