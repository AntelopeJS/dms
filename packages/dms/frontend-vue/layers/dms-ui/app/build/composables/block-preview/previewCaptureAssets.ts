import { isString } from "../../../../../dms-core/app/utils/type-check";

const UNICODE_RANGE_ALL = "U+0-10FFFF";
const FONT_URL = /url\(\s*["']?([^"')\s]+)["']?\s*\)/;

const dataUrls = new Map<string, Promise<string>>();

function readAsDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.addEventListener("load", () =>
      isString(reader.result)
        ? resolve(reader.result)
        : reject(new Error("The file is not readable as a data URL")),
    );
    reader.addEventListener("error", () => reject(reader.error));
    reader.readAsDataURL(blob);
  });
}

async function fetchDataUrl(url: string): Promise<string> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url} answered ${response.status}`);
  return readAsDataUrl(await response.blob());
}

async function fetchDataUrlOnce(url: string): Promise<string> {
  try {
    return await fetchDataUrl(url);
  } catch (error) {
    dataUrls.delete(url);
    throw error;
  }
}

/**
 * The file at `url` as a data URL. A captured frame carries its fonts and its
 * pictures inside its own markup, since an image drawn from an SVG loads
 * nothing. Each file is fetched once per document, as this module is
 * evaluated once per document; a failed fetch is tried again on the next ask.
 */
export function dataUrlOf(url: string): Promise<string> {
  const known = dataUrls.get(url);
  if (known) return known;
  const fetched = fetchDataUrlOnce(url);
  dataUrls.set(url, fetched);
  return fetched;
}

function unquoted(value: string): string {
  return value.trim().replace(/^["']|["']$/g, "");
}

function orNormal(value: string): string {
  return value.trim() === "" ? "normal" : value.trim();
}

/** A `unicode-range` as one string whichever way it is spelled: upper case, no spaces, no leading zeros. */
function rangeKey(value: string): string {
  const range = value.trim() === "" ? UNICODE_RANGE_ALL : value;
  return range
    .split(",")
    .map((part) =>
      part
        .trim()
        .toUpperCase()
        .replace(/^U\+/, "")
        .replace(/\b0+(?=[0-9A-F?])/g, ""),
    )
    .join(",");
}

/** What a capture reads of a `@font-face` rule. */
export interface FontFaceRuleLike {
  style: Pick<CSSStyleDeclaration, "getPropertyValue">;
  parentStyleSheet: Pick<CSSStyleSheet, "href"> | null;
}

/** What a capture reads of a loaded font. */
export type FontFaceLike = Pick<
  FontFace,
  "family" | "style" | "weight" | "unicodeRange" | "status"
>;

/** Whether `rule` declares `face`: the family, style, weight and unicode range all agree, so a subset or an italic never stands for another. */
export function declares(rule: FontFaceRuleLike, face: FontFaceLike): boolean {
  const { style } = rule;
  return (
    unquoted(style.getPropertyValue("font-family")) === unquoted(face.family) &&
    orNormal(style.getPropertyValue("font-style")) === orNormal(face.style) &&
    orNormal(style.getPropertyValue("font-weight")) === orNormal(face.weight) &&
    rangeKey(style.getPropertyValue("unicode-range")) ===
      rangeKey(face.unicodeRange)
  );
}

function* ruleLists(sheets: Iterable<CSSStyleSheet>): Generator<CSSRule> {
  const pending: CSSRuleList[] = [];
  for (const sheet of sheets) {
    try {
      pending.push(sheet.cssRules);
    } catch {
      continue;
    }
  }
  while (pending.length > 0) {
    const rules = pending.shift();
    for (const rule of rules ?? []) {
      yield rule;
      if (rule instanceof CSSGroupingRule) pending.push(rule.cssRules);
    }
  }
}

/** Every `@font-face` rule of the document's style sheets, those inside a group rule too. */
export function fontFaceRules(
  sheets: Iterable<CSSStyleSheet>,
): CSSFontFaceRule[] {
  return [...ruleLists(sheets)].filter(
    (rule): rule is CSSFontFaceRule => rule instanceof CSSFontFaceRule,
  );
}

/** One `@font-face` rule that draws `rule`'s face from a data URL; undefined when the rule names no file. */
async function inlinedFace(
  rule: FontFaceRuleLike,
): Promise<string | undefined> {
  const file = FONT_URL.exec(rule.style.getPropertyValue("src"))?.[1];
  if (!file) return undefined;
  const base = rule.parentStyleSheet?.href ?? document.baseURI;
  const range = rule.style.getPropertyValue("unicode-range");
  const descriptors = [
    `font-family:${JSON.stringify(unquoted(rule.style.getPropertyValue("font-family")))}`,
    `font-style:${orNormal(rule.style.getPropertyValue("font-style"))}`,
    `font-weight:${orNormal(rule.style.getPropertyValue("font-weight"))}`,
    ...(range.trim() === "" ? [] : [`unicode-range:${range}`]),
    `src:url(${await dataUrlOf(new URL(file, base).href)})`,
  ];
  return `@font-face{${descriptors.join(";")}}`;
}

/**
 * The `@font-face` rules of the fonts the document has loaded, each with its
 * file as a data URL: a face is matched to its rule on family, style, weight
 * and unicode range, so a page drawing an italic or a subset gets those
 * files. A face with no rule, or whose file cannot be read, is left out.
 */
export async function loadedFontCss(
  faces: Iterable<FontFaceLike>,
  rules: Iterable<FontFaceRuleLike>,
): Promise<string> {
  const declaring = [...rules];
  const declared = [...faces]
    .filter((face) => face.status === "loaded")
    .flatMap((face) => declaring.filter((rule) => declares(rule, face)));
  const inlined = await Promise.all(
    [...new Set(declared)].map((rule) =>
      inlinedFace(rule).catch(() => undefined),
    ),
  );
  return inlined.filter((face) => face !== undefined).join("\n");
}

/** Replaces the `src` of each `<img>` of `root` with a data URL, so the image draws without a request; an image that cannot be read is left as it is. */
export async function inlineImages(root: Element): Promise<void> {
  await Promise.all(
    [...root.querySelectorAll("img")].map(async (image) => {
      const src = image.getAttribute("src");
      image.removeAttribute("srcset");
      if (!src || src.startsWith("data:")) return;
      try {
        image.setAttribute(
          "src",
          await dataUrlOf(new URL(src, document.baseURI).href),
        );
      } catch {
        return;
      }
    }),
  );
}
