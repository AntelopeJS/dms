import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("..", import.meta.url));

/** The files the block count of the README's blocks banner shows in, from the repository root. */
export const BANNER_FILES = {
  catalog: "packages/dms/docs-data/blocks.json",
  banner: "docs/media/readme/blocks.svg",
  readme: "README.md",
};

/** @type {("banner" | "readme")[]} */
const SHOWN_IN = ["banner", "readme"];

/**
 * Each phrase that shows the block count, and how many times it appears in
 * the banner and in the README's description of it.
 *
 * @type {{ pattern: RegExp, text: (count: number) => string, banner: number, readme: number }[]}
 */
const PHRASES = [
  {
    pattern: /\b\d+ DMS building blocks appear/gu,
    text: (count) => `${count} DMS building blocks appear`,
    banner: 2,
    readme: 1,
  },
  {
    pattern: /a counter climbs to \d+\./gu,
    text: (count) => `a counter climbs to ${count}.`,
    banner: 2,
    readme: 1,
  },
  {
    pattern: /Caption: \d+ blocks\./gu,
    text: (count) => `Caption: ${count} blocks.`,
    banner: 2,
    readme: 1,
  },
  {
    pattern: /(<text [^>]*class="x c6"[^>]*>)\d+(<\/text>)/gu,
    text: (count) => `$1${count}$2`,
    banner: 1,
    readme: 0,
  },
];

/**
 * The number of blocks the docs catalog lists.
 *
 * @param {string} catalogText The text of `packages/dms/docs-data/blocks.json`.
 * @returns {number}
 */
export function catalogBlockCount(catalogText) {
  /** @type {unknown} */
  const blocks = Object.getOwnPropertyDescriptor(
    Object(JSON.parse(catalogText)),
    "blocks",
  )?.value;
  if (!Array.isArray(blocks)) {
    throw new Error(`${BANNER_FILES.catalog} lists no blocks`);
  }
  return blocks.length;
}

/**
 * `text` with every phrase of the blocks banner showing `count`.
 *
 * @param {string} text The banner's SVG or the README.
 * @param {"banner" | "readme"} file Which of the two `text` is.
 * @param {number} count The number of blocks to show.
 * @returns {string}
 */
export function withBlockCount(text, file, count) {
  return PHRASES.reduce((current, phrase) => {
    const found = current.match(phrase.pattern)?.length ?? 0;
    if (found !== phrase[file]) {
      throw new Error(
        `${BANNER_FILES[file]} shows ${phrase.pattern} ${found} times, not ${phrase[file]}`,
      );
    }
    return current.replace(phrase.pattern, phrase.text(count));
  }, text);
}

/**
 * The banner and the README as they should read, with the count of the
 * catalog, by their path from the repository root.
 *
 * @returns {Map<string, { current: string, expected: string }>}
 */
export function bannerTexts() {
  const read = (path) => readFileSync(`${ROOT}${path}`, "utf8");
  const count = catalogBlockCount(read(BANNER_FILES.catalog));
  return new Map(
    SHOWN_IN.map((file) => {
      const current = read(BANNER_FILES[file]);
      return [
        BANNER_FILES[file],
        { current, expected: withBlockCount(current, file, count) },
      ];
    }),
  );
}

if (import.meta.main) {
  for (const [path, { current, expected }] of bannerTexts()) {
    if (current !== expected) writeFileSync(`${ROOT}${path}`, expected);
  }
}
