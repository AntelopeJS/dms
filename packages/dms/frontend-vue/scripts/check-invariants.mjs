import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { brotliDecompressSync } from "node:zlib";
import ts from "typescript";
import { parse } from "vue/compiler-sfc";
import { z } from "zod";
import { assertApiErrorPresentation } from "./check-api-error-presentation.mjs";
import "./test-api-error-presentation.mjs";
import { assertDmsComponents } from "./check-dms-components.mjs";
import { assertAtomKeysDocumented, assertCardFrames } from "./check-atoms.mjs";
import "./test-atoms.mjs";
import { assertPublicComponentsGenerated } from "./public-components.mjs";
import { assertInterfaceCopies } from "./interface-copies.mjs";
import "./test-interface-copies.mjs";
import "./test-public-components.mjs";
import "./test-dms-components.mjs";
import "./check-autoimport-boundaries.mjs";
import "./test-autoimport-boundaries.mjs";
import { assertDesignSystemVocabulary } from "./check-design-system-vocabulary.mjs";
import "./design-system-vocabulary.test.mjs";
import { dig } from "./check-page-invariants.mjs";
import "../../../../checks/notification-tone-contract.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const LAYERS_DIR = join(ROOT, "layers");

const JsonObject = z.record(z.string(), z.unknown());
const NonBlankText = z.string().regex(/\S/);

/**
 * @param {string} file
 * @returns {unknown} The parsed JSON of `file`.
 */
function readJson(file) {
  return JSON.parse(readFileSync(file, "utf8"));
}

function checkCoreErrorFallback() {
  for (const locale of ["en-GB", "fr-FR"]) {
    const messages = readJson(
      join(LAYERS_DIR, `dms-core/i18n/locales/core-${locale}.json`),
    );
    assert.ok(
      NonBlankText.safeParse(dig(messages, ["error", "500", "description"]))
        .success,
      `${locale}: always load error.500.description`,
    );
    assert.ok(
      NonBlankText.safeParse(dig(messages, ["error", "read_only_demo"]))
        .success,
      `${locale}: translate error.read_only_demo`,
    );
  }
}

/**
 * @param {string} dir
 * @returns {string[]} The source files under `dir`.
 */
function collectSources(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const file = join(dir, entry.name);
    if (entry.name === "node_modules" || entry.name.startsWith(".")) return [];
    if (entry.isDirectory()) return collectSources(file);
    return /\.(?:vue|ts)$/.test(entry.name) ? [file] : [];
  });
}

const sources = collectSources(LAYERS_DIR).map((file) => ({
  file,
  source: readFileSync(file, "utf8"),
}));

function checkAccessibleNames() {
  const literals = sources.flatMap(({ file, source }) =>
    file.endsWith(".vue")
      ? [
          ...(
            parse(source, { filename: file }).descriptor.template?.content ?? ""
          ).matchAll(
            /\s(?:aria-label|title)\s*=\s*(?:"[A-Za-z][^"{]*"|'[A-Za-z][^'{]*')/g,
          ),
        ].map((match) => `${relative(LAYERS_DIR, file)}:${match[0].trim()}`)
      : [],
  );
  assert.deepEqual(
    literals,
    [],
    "Bind aria-label and title to translated text",
  );
}

function checkPluginRegistration() {
  const manifests = ["dms.frontend.ts", "deferred-plugins.ts"]
    .map((file) => readFileSync(join(ROOT, file), "utf8"))
    .join("\n");
  const missing = [];
  for (const layer of readdirSync(LAYERS_DIR)) {
    const pluginsDir = join(LAYERS_DIR, layer, "app/plugins");
    if (!existsSync(pluginsDir)) continue;
    for (const file of readdirSync(pluginsDir).filter((name) =>
      name.endsWith(".ts"),
    )) {
      const plugin = `./layers/${layer}/app/plugins/${file.replace(/\.ts$/, "")}`;
      if (!manifests.includes(`"${plugin}"`)) missing.push(plugin);
    }
  }
  assert.deepEqual(
    missing,
    [],
    "Register layer plugins in a frontend manifest",
  );
}

function checkCompareModeLabels() {
  const source = readFileSync(
    resolve(ROOT, "../../interface-dms/src/base/data-types/compare-types.ts"),
    "utf8",
  );
  const modes = [
    ...source.matchAll(/@RegisterDataCompareMode\(\s*"([a-z_]+)"/g),
  ].map(([, id]) => id);
  assert.ok(
    modes.length > 0,
    "No compare modes found in the interface registry",
  );
  const missing = [];
  for (const locale of ["en-GB", "fr-FR"]) {
    const messages = readJson(
      join(LAYERS_DIR, `dms-ui/i18n/locales/ui-${locale}.json`),
    );
    for (const mode of modes) {
      if (!dig(messages, ["dms", "table", "compare_mode", mode]))
        missing.push(`${locale}:${mode}`);
    }
  }
  assert.deepEqual(missing, [], "Translate every registered compare mode");
}

function checkFormErrorSummaryLabels() {
  for (const locale of ["en-GB", "fr-FR"]) {
    const messages = readJson(
      join(LAYERS_DIR, `dms-ui/i18n/locales/ui-${locale}.json`),
    );
    const resolved = dig(messages, [
      "dms",
      "form",
      "error_summary",
      "resolved",
    ]);
    assert.ok(
      NonBlankText.safeParse(resolved).success,
      `${locale}: translate dms.form.error_summary.resolved`,
    );
  }
}

/**
 * @param {Record<string, unknown>} messages
 * @param {string} [prefix]
 * @returns {string[]} The dotted key of every leaf of `messages`.
 */
function messageKeys(messages, prefix = "") {
  return Object.entries(messages).flatMap(([key, value]) => {
    const path = prefix ? `${prefix}.${key}` : key;
    const nested = JsonObject.safeParse(value);
    return nested.success ? messageKeys(nested.data, path) : [path];
  });
}

/**
 * @param {string} layer
 * @param {{ name: string; keys: Set<string> }[]} catalogs
 * @returns {string[]} One diagnostic per key a catalog lacks.
 */
function catalogGaps(layer, catalogs) {
  /** @type {string[]} */
  const gaps = [];
  for (const { name, keys } of catalogs) {
    for (const other of catalogs) {
      for (const key of other.keys) {
        if (!keys.has(key)) gaps.push(`${layer}/${name}: ${key}`);
      }
    }
  }
  return gaps;
}

/**
 * One French term for two-factor authentication: the security page once
 * read "Double authentification" in its status card and "Authentification à
 * deux facteurs" in its section title.
 */
function checkFrenchTwoFactorTerm() {
  /** @type {string[]} */
  const mixed = [];
  for (const layer of readdirSync(LAYERS_DIR)) {
    const dir = join(LAYERS_DIR, layer, "i18n/locales");
    if (!existsSync(dir)) continue;
    for (const name of readdirSync(dir).filter((file) =>
      file.endsWith("fr-FR.json"),
    )) {
      for (const [line, text] of readFileSync(join(dir, name), "utf8")
        .split("\n")
        .entries()) {
        if (/double (?:authentification|facteur)/iu.test(text))
          mixed.push(`${layer}/${name}:${line + 1}`);
      }
    }
  }
  assert.deepEqual(
    mixed,
    [],
    'Say "authentification à deux facteurs" in French, never "double authentification"',
  );
}

function checkLocaleKeyParity() {
  /** @type {string[]} */
  const gaps = [];
  for (const layer of readdirSync(LAYERS_DIR)) {
    const dir = join(LAYERS_DIR, layer, "i18n/locales");
    if (!existsSync(dir)) continue;
    const catalogs = readdirSync(dir)
      .filter((name) => name.endsWith(".json"))
      .map((name) => ({
        name,
        keys: new Set(messageKeys(JsonObject.parse(readJson(join(dir, name))))),
      }));
    gaps.push(...catalogGaps(layer, catalogs));
  }
  assert.deepEqual(gaps, [], "Translate every key in every locale of a layer");
}

/**
 * @param {string} key
 * @param {string} source
 * @returns {string} The part of `key` before its first dynamic segment.
 */
function staticPrefix(key, source) {
  const resolved = key.replace(
    /\$\{(\w+)\}/g,
    /**
     * @param {string} interpolation
     * @param {string} name
     */
    (interpolation, name) => {
      const declaration = source.match(
        new RegExp(`\\bconst ${name} = ("[^"]*"|'[^']*'|\`[^\`$]*\`)`),
      );
      return declaration ? declaration[1].slice(1, -1) : interpolation;
    },
  );
  return resolved.split("${")[0] ?? "";
}

function checkAsyncDataKeyOwners() {
  /** @type {Map<string, Set<string>>} */
  const owners = new Map();
  for (const { file, source } of sources) {
    for (const match of source.matchAll(
      /useDms(?:Lazy)?AsyncData(?:<[^(]*>)?\(\s*(?:\(\)\s*=>\s*)?(?:`([^`]*)`|"([^"]*)"|'([^']*)')/g,
    )) {
      const prefix = staticPrefix(
        match[1] ?? match[2] ?? match[3] ?? "",
        source,
      );
      if (!prefix) continue;
      const files = owners.get(prefix) ?? new Set();
      files.add(relative(LAYERS_DIR, file));
      owners.set(prefix, files);
    }
  }
  const shared = [...owners]
    .filter(([, files]) => files.size > 1)
    .map(([prefix, files]) => `${prefix} -> ${[...files].join(", ")}`);
  assert.deepEqual(
    shared,
    [],
    "Declare each async data key prefix in one file",
  );
}

function checkAsyncDataScopeRegistration() {
  assert.match(
    readFileSync(join(ROOT, "dms.frontend.ts"), "utf8"),
    /registerPlugin\(asyncDataScopePlugin, \{ enforce: "pre" \}\)/,
    "Register asyncDataScopePlugin with enforce pre before module plugins read data",
  );
}

function checkFontAssetUrls() {
  const stylesheet = join(
    LAYERS_DIR,
    "dms-layout/app/assets/css/foundation.css",
  );
  const urls = [
    ...readFileSync(stylesheet, "utf8").matchAll(
      /@font-face\s*\{[^}]*?src:\s*url\("([^"]+)"\)/g,
    ),
  ].map(([, url]) => url);
  assert.ok(
    urls.length > 0,
    "No font-face URLs found in the layout stylesheet",
  );
  for (const url of urls) {
    assert.doesNotMatch(
      url,
      /^(?:\/|[a-z][a-z\d+.-]*:)/i,
      `${url} must be a relative font asset URL`,
    );
    assert.ok(
      existsSync(resolve(dirname(stylesheet), url)),
      `${url} must resolve to a bundled font asset`,
    );
  }
}

function checkOnboardingPageMeta() {
  assert.match(
    readFileSync(
      join(LAYERS_DIR, "dms-onboarding/app/custom-pages/onboarding.vue"),
      "utf8",
    ),
    /defineDmsPageMeta\(/,
    "Declare onboarding page meta so global middleware runs on direct loads",
  );
}

const KNOWN_TAGS =
  "cmap head hhea hmtx maxp name OS/2 post cvt_ fpgm glyf loca prep CFF_ VORG EBDT EBLC gasp hdmx kern LTSH PCLT VDMX vhea vmtx BASE GDEF GPOS GSUB EBSC JSTF MATH CBDT CBLC COLR CPAL SVG_ sbix acnt avar bdat bloc bsln cvar fdsc feat fmtx fvar gvar hsty just lcar mort morx opbd prop trak Zapf Silf Glat Gloc Feat Sill"
    .split(" ")
    .map((tag) => tag.replace("_", " "));
const HEADER_SIZE = 48;
const NUM_TABLES_OFFSET = 12;
const CUSTOM_TAG_INDEX = 63;
const TAG_INDEX_MASK = 0x3f;
const TRANSFORM_SHIFT = 6;
const UNICODE_PLATFORM = 0;
const WINDOWS_PLATFORM = 3;
const WINDOWS_UNICODE_BMP = 1;
const SEGMENT_MAPPING_FORMAT = 4;

/**
 * @param {Buffer} data
 * @param {{ at: number }} cursor
 * @returns {number} The decoded integer, moving `cursor` past it.
 */
function readBase128(data, cursor) {
  let value = 0;
  for (;;) {
    const byte = data[cursor.at++];
    assert.notEqual(byte, undefined, "Truncated WOFF2 table directory");
    value = value * 128 + (byte & 0x7f);
    if (!(byte & 0x80)) return value;
  }
}

/**
 * @param {Buffer} file
 * @returns {Buffer} The `cmap` table of the font `file`.
 */
function readCmap(file) {
  const numTables = file.readUInt16BE(NUM_TABLES_OFFSET);
  const cursor = { at: HEADER_SIZE };
  const tables = [];
  for (let index = 0; index < numTables; index++) {
    const flags = file[cursor.at++];
    const tagIndex = flags & TAG_INDEX_MASK;
    let tag = KNOWN_TAGS[tagIndex] ?? "";
    if (tagIndex === CUSTOM_TAG_INDEX) {
      tag = file.toString("latin1", cursor.at, cursor.at + 4);
      cursor.at += 4;
    }
    const transform = flags >> TRANSFORM_SHIFT;
    const originalLength = readBase128(file, cursor);
    const isTransformed =
      tag === "glyf" || tag === "loca" ? transform === 0 : transform !== 0;
    const length = isTransformed ? readBase128(file, cursor) : originalLength;
    tables.push({ tag, length });
  }
  const data = brotliDecompressSync(file.subarray(cursor.at));
  let offset = 0;
  for (const table of tables) {
    if (table.tag === "cmap")
      return data.subarray(offset, offset + table.length);
    offset += table.length;
  }
  throw new Error("no cmap table");
}

/**
 * @param {Buffer} cmap
 * @param {number} codePoint
 * @returns {number} The glyph index of `codePoint`, or `0` when the font has none.
 */
function glyphOf(cmap, codePoint) {
  const count = cmap.readUInt16BE(2);
  for (let index = 0; index < count; index++) {
    const record = 4 + index * 8;
    const platform = cmap.readUInt16BE(record);
    const encoding = cmap.readUInt16BE(record + 2);
    const subtable = cmap.subarray(cmap.readUInt32BE(record + 4));
    const isUnicode =
      platform === UNICODE_PLATFORM ||
      (platform === WINDOWS_PLATFORM && encoding === WINDOWS_UNICODE_BMP);
    if (!isUnicode || subtable.readUInt16BE(0) !== SEGMENT_MAPPING_FORMAT)
      continue;
    const segments = subtable.readUInt16BE(6) / 2;
    const ends = 14;
    const starts = ends + segments * 2 + 2;
    const deltas = starts + segments * 2;
    const rangeOffsets = deltas + segments * 2;
    for (let segment = 0; segment < segments; segment++) {
      const end = subtable.readUInt16BE(ends + segment * 2);
      if (codePoint > end) continue;
      const start = subtable.readUInt16BE(starts + segment * 2);
      if (codePoint < start) return 0;
      const delta = subtable.readUInt16BE(deltas + segment * 2);
      const rangeOffsetAt = rangeOffsets + segment * 2;
      const rangeOffset = subtable.readUInt16BE(rangeOffsetAt);
      if (rangeOffset === 0) return (codePoint + delta) & 0xffff;
      const glyph = subtable.readUInt16BE(
        rangeOffsetAt + rangeOffset + (codePoint - start) * 2,
      );
      return glyph === 0 ? 0 : (glyph + delta) & 0xffff;
    }
    return 0;
  }
  throw new Error("no Unicode BMP subtable");
}

function checkGeistNarrowSpace() {
  for (const name of [
    "Geist-Variable.woff2",
    "Geist-Italic-Variable.woff2",
    "GeistMono-Variable.woff2",
    "GeistMono-Italic-Variable.woff2",
  ]) {
    const cmap = readCmap(
      readFileSync(join(LAYERS_DIR, "dms-layout/app/assets/fonts", name)),
    );
    const noBreakSpace = glyphOf(cmap, 0xa0);
    assert.notEqual(noBreakSpace, 0, `${name} has no no-break space glyph`);
    assert.equal(
      glyphOf(cmap, 0x202f),
      noBreakSpace,
      `${name} must map U+202F to its no-break space glyph`,
    );
  }
}

const commentFreePrinter = ts.createPrinter({ removeComments: true });

/**
 * @param {string} file
 * @returns {Map<string, string>} Each top-level declaration of `file` by
 * name, printed without its comments and its `export`.
 */
function topLevelDeclarations(file) {
  const source = ts.createSourceFile(
    file,
    readFileSync(file, "utf8"),
    ts.ScriptTarget.Latest,
    true,
  );
  /** @type {Map<string, string>} */
  const declarations = new Map();
  for (const statement of source.statements) {
    const name = ts.isVariableStatement(statement)
      ? statement.declarationList.declarations[0]?.name.getText(source)
      : ts.isFunctionDeclaration(statement) ||
          ts.isTypeAliasDeclaration(statement) ||
          ts.isInterfaceDeclaration(statement)
        ? statement.name?.text
        : undefined;
    if (!name) continue;
    const printed = commentFreePrinter
      .printNode(ts.EmitHint.Unspecified, statement, source)
      .replace(/^export /, "");
    declarations.set(name, printed);
  }
  return declarations;
}

/** What the server's legal identifier rules declare for its filters alone. */
const SERVER_ONLY_IDENTIFIER_RULES = new Set(["identifierFilterText"]);

/**
 * The browser reads legal identifiers with the server's rules: every
 * declaration of the interface's rule file but its filters', and its
 * `CompanyNumberCountry`, has its exact copy in the Vue layer's.
 */
function checkLegalIdentifierParity() {
  const interfaceDataTypes = resolve(
    ROOT,
    "../../interface-dms/src/base/data-types",
  );
  const browser = topLevelDeclarations(
    join(LAYERS_DIR, "dms-ui/app/build/utils/legalIdentifier.ts"),
  );
  const server = topLevelDeclarations(
    join(interfaceDataTypes, "internal/legal-identifiers.ts"),
  );
  server.set(
    "CompanyNumberCountry",
    topLevelDeclarations(join(interfaceDataTypes, "default/options.ts")).get(
      "CompanyNumberCountry",
    ),
  );
  const drifted = [...server]
    .filter(([name]) => !SERVER_ONLY_IDENTIFIER_RULES.has(name))
    .filter(([name, code]) => browser.get(name) !== code)
    .map(([name]) => name);
  assert.deepEqual(
    drifted,
    [],
    "Copy each legal identifier rule of interface-dms into the Vue layer's legalIdentifier.ts as is",
  );
}

/** Every `@vitest-environment` pragma is its own comment, outside any doc block. */
function checkVitestPragmas() {
  const misplaced = [
    ...sources,
    ...collectSources(join(ROOT, "tests")).map((file) => ({
      file,
      source: readFileSync(file, "utf8"),
    })),
  ].flatMap(({ file, source }) =>
    [...source.matchAll(/\/\*\*[\s\S]*?\*\//g)]
      .filter((match) => match[0].includes("@vitest-environment"))
      .map(() => relative(ROOT, file)),
  );
  assert.deepEqual(
    misplaced,
    [],
    "Write @vitest-environment as its own `//` comment on the first line, outside any doc block",
  );
}

/** @type {[string, () => unknown][]} */
const CHECKS = [
  ["API error presentation", () => assertApiErrorPresentation([LAYERS_DIR])],
  [
    "DMS components",
    () => assertDmsComponents({ layer: ROOT, sources: [join(ROOT, "../src")] }),
  ],
  ["design-system lint vocabulary", assertDesignSystemVocabulary],
  ["core error fallback", checkCoreErrorFallback],
  ["translated accessible names", checkAccessibleNames],
  ["layer plugin registration", checkPluginRegistration],
  ["compare mode labels", checkCompareModeLabels],
  ["form error summary labels", checkFormErrorSummaryLabels],
  ["locale key parity", checkLocaleKeyParity],
  ["French two-factor term", checkFrenchTwoFactorTerm],
  ["async data key ownership", checkAsyncDataKeyOwners],
  ["async data scope registration", checkAsyncDataScopeRegistration],
  ["Geist narrow no-break spaces", checkGeistNarrowSpace],
  ["font asset URLs", checkFontAssetUrls],
  ["onboarding page meta", checkOnboardingPageMeta],
  ["vitest environment pragmas", checkVitestPragmas],
  ["legal identifier rule parity", checkLegalIdentifierParity],
  [
    "card frames from the card atom",
    () => assertCardFrames({ layersDir: LAYERS_DIR, sources }),
  ],
  [
    "atom keys in the atoms and classes page",
    () =>
      assertAtomKeysDocumented({
        atoms: join(LAYERS_DIR, "dms-ui/app/build/atoms/atoms.ts"),
        guide: join(ROOT, "../docs/05.design-system/4.atoms-and-classes.md"),
      }),
  ],
  ["public component contracts", assertPublicComponentsGenerated],
  ["interface contract copies", assertInterfaceCopies],
];

for (const [name, check] of CHECKS) {
  try {
    await check();
    console.log(`PASS ${name}`);
  } catch (error) {
    console.error(`FAIL ${name}`);
    console.error(error);
    process.exitCode = 1;
  }
}
