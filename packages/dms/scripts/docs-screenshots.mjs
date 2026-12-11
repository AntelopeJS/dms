import { mkdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import {
  isRecord,
  optionalNumber,
  parseJsonEntries,
} from "./helpers/json-record.mjs";

const DEFAULT_BASE_URL = "http://localhost:3001";
const PREVIEW_PATH = "/dms-preview";
const THEME = "dark";
const DEFAULT_WIDTH = 720;
const VIEWPORT_HEIGHT = 900;
const DEVICE_SCALE_FACTOR = 2;
const READY_TIMEOUT_MS = 30_000;
const SETTLE_MS = 1_500;
const BYTES_PER_KILOBYTE = 1024;
const DEFAULT_CONCURRENCY = 4;
const CLOCK_UTC_HOUR = 8;
const CLOCK_UTC_MINUTE = 30;
const PREVIEW_SELECTOR = "[data-dms-block-preview]";
const BLOCK_SELECTOR = "[data-dms-preview-block]";
const ISSUE_SELECTOR = "[data-dms-preview-issue]";
const LOADING_SELECTOR = `${PREVIEW_SELECTOR} .animate-pulse`;

const packageRoot = dirname(dirname(fileURLToPath(import.meta.url)));
const examplesPath = join(packageRoot, "docs-data", "examples.json");
const outputDir = join(packageRoot, "docs", "images", "blocks");

/** @typedef {import("playwright-core").Page} Page */
/** @typedef {import("playwright-core").Browser} Browser */
/** @typedef {ReturnType<typeof readOptions>} Options */
/** @typedef {ReturnType<typeof readExamples>[number]} Entry */
/** @typedef {{ type: unknown, options: unknown, children: unknown, width: number | undefined }} Example */

/**
 * @param {string | undefined} value
 * @returns {number}
 */
function readConcurrency(value) {
  if (value === undefined) return DEFAULT_CONCURRENCY;
  const concurrency = Number(value);
  if (!Number.isInteger(concurrency) || concurrency < 1) {
    throw new RangeError(`concurrency must be a positive integer: ${value}`);
  }
  return concurrency;
}

function readOptions() {
  const { values } = parseArgs({
    options: {
      "base-url": { type: "string" },
      concurrency: { type: "string" },
      only: { type: "string" },
    },
  });
  return {
    baseUrl:
      values["base-url"] ?? process.env.DMS_PREVIEW_URL ?? DEFAULT_BASE_URL,
    concurrency: readConcurrency(
      values.concurrency ?? process.env.DMS_SCREENSHOT_CONCURRENCY,
    ),
    only: values.only ? new Set(values.only.split(",")) : undefined,
  };
}

/** @param {Set<string> | undefined} only */
function readExamples(only) {
  const examples = parseJsonEntries(
    readFileSync(examplesPath, "utf8"),
    examplesPath,
  );
  return only ? examples.filter(([id]) => only.has(id)) : examples;
}

/**
 * What the preview page is asked to render for an example. An entry that is
 * not an object leaves the block to the preview page, and a `null` entry or a
 * `width` that is neither a number nor `null` is refused.
 * @param {unknown} value
 * @returns {Example}
 */
function exampleOf(value) {
  if (value === null) throw new TypeError("example is null");
  /** @type {Record<string, unknown>} */
  const node = isRecord(value) ? value : {};
  return {
    type: node.type,
    options: node.options,
    children: node.children,
    width: optionalNumber(node, "width"),
  };
}

/**
 * @param {string} baseUrl
 * @param {Example} example
 */
function previewUrl(baseUrl, example) {
  const { type, options, children } = example;
  const state = {
    tree: { type, options, children },
    theme: THEME,
    padding: true,
  };
  const encoded = Buffer.from(JSON.stringify(state)).toString("base64url");
  return `${baseUrl}${PREVIEW_PATH}?state=${encoded}`;
}

/** @param {Page} page */
async function waitForBlocks(page) {
  await page.waitForSelector(BLOCK_SELECTOR, { timeout: READY_TIMEOUT_MS });
  await page.waitForFunction(
    (selector) => !document.querySelector(selector),
    LOADING_SELECTOR,
    { timeout: READY_TIMEOUT_MS },
  );
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(SETTLE_MS);
}

/**
 * The instant every page reads as now: half an hour after the 08:00 UTC of
 * today that the playground's Helio fixtures count their rows from. The labels
 * that count from now ("Updated 3 s ago", a relative date cell) then read the
 * same in every capture, however long the page took to load.
 * @param {Date} [now]
 */
function pageClock(now = new Date()) {
  return new Date(
    Date.UTC(
      now.getUTCFullYear(),
      now.getUTCMonth(),
      now.getUTCDate(),
      CLOCK_UTC_HOUR,
      CLOCK_UTC_MINUTE,
    ),
  );
}

/**
 * @param {Browser} browser
 * @param {string} baseUrl
 * @param {Entry} entry
 */
async function capture(browser, baseUrl, [id, value]) {
  const example = exampleOf(value);
  const context = await browser.newContext({
    viewport: {
      width: example.width ?? DEFAULT_WIDTH,
      height: VIEWPORT_HEIGHT,
    },
    deviceScaleFactor: DEVICE_SCALE_FACTOR,
    colorScheme: THEME,
  });
  try {
    await context.clock.setFixedTime(pageClock());
    const page = await context.newPage();
    await page.goto(previewUrl(baseUrl, example), { waitUntil: "load" });
    await waitForBlocks(page);
    if (await page.locator(ISSUE_SELECTOR).count()) {
      throw new Error(await page.locator(ISSUE_SELECTOR).first().innerText());
    }
    const path = join(outputDir, `${id}.${THEME}.png`);
    await page
      .locator(PREVIEW_SELECTOR)
      .screenshot({ path, animations: "disabled" });
    return path;
  } finally {
    await context.close();
  }
}

/** @param {string} path */
function report(path) {
  const kilobytes = Math.round(statSync(path).size / BYTES_PER_KILOBYTE);
  console.log(`${relative(process.cwd(), path)} (${kilobytes} KB)`);
}

/**
 * Captures the examples with up to `options.concurrency` captures in flight
 * on the one browser. Each capture keeps its own context, so a worker shares
 * nothing with the others but the queue.
 * @param {Browser} browser
 * @param {Options} options
 * @param {Entry[]} examples
 */
async function captureAll(browser, options, examples) {
  /** @type {string[]} */
  const failures = [];
  const queue = examples.values();
  const worker = async () => {
    for (const entry of queue) {
      try {
        report(await capture(browser, options.baseUrl, entry));
      } catch (error) {
        failures.push(`${entry[0]}: ${error.message}`);
      }
    }
  };
  const workers = Math.min(options.concurrency, examples.length);
  await Promise.all(Array.from({ length: workers }, worker));
  return failures;
}

const options = readOptions();
mkdirSync(outputDir, { recursive: true });
/** Loads playwright-core on demand: it is an optional dependency, so an install may skip it. */
async function launchChromium() {
  const { chromium } = await import("playwright-core");
  return chromium.launch();
}

const browser = await launchChromium();
const failures = await captureAll(
  browser,
  options,
  readExamples(options.only),
).finally(() => browser.close());
if (failures.length) {
  console.error(`Not captured:\n${failures.join("\n")}`);
  process.exit(1);
}
