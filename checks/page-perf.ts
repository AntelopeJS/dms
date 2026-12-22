import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { cpus, tmpdir } from "node:os";
import { join } from "node:path";
import { parseArgs } from "node:util";
import lighthouse, { desktopConfig } from "lighthouse";
import { chromium, type BrowserContext, type Page } from "playwright-core";
import { z } from "zod";
import {
  declaredPages,
  sessionCookies,
  type DeclaredPage,
} from "./dms-pages.ts";

const USAGE = `usage: node checks/page-perf.ts <url> <session.json> <out> [--runs 3] [--module <id>]

Measures every page the DMS at <url> declares and writes <out>.json and <out>.md.
<session.json> is the Playwright storage state of a signed-in owner:
npx playwright open --save-storage=<session.json> <url>

A visit warms each page and reads its heap, then Lighthouse's desktop preset
runs --runs times with an empty cache; the row is the run of the median score.
The scores follow this machine's CPU: run it on an idle machine, and compare
only runs of one machine.`;

const GOOD_SCORE = 90;
const DESKTOP = { width: 1350, height: 940 };
const QUIET_MS = 1000;
const SETTLE_LIMIT_MS = 20_000;
const LOAD_LIMIT_MS = 120_000;
const FIRST_ERROR_STATUS = 400;
const BYTE_TYPES = ["script", "stylesheet", "font", "image", "document"];

const MetricSchema = z.object({ numericValue: z.number() });
const ReportSchema = z.object({
  runtimeError: z.object({ message: z.string() }).optional(),
  categories: z.object({ performance: z.object({ score: z.number() }) }),
  audits: z.object({
    "first-contentful-paint": MetricSchema,
    "largest-contentful-paint": MetricSchema,
    "total-blocking-time": MetricSchema,
    "cumulative-layout-shift": MetricSchema,
    "speed-index": MetricSchema,
    "server-response-time": MetricSchema,
    "resource-summary": z.object({
      details: z.object({
        items: z.array(
          z.object({ resourceType: z.string(), transferSize: z.number() }),
        ),
      }),
    }),
    "long-tasks": z.object({
      details: z.object({
        debugData: z.object({
          tasks: z.array(z.object({ duration: z.number() })),
        }),
      }),
    }),
  }),
});
const RowsSchema = z.object({
  results: z.array(z.object({ _id: z.string() })),
});

interface Run {
  score: number;
  fcpMs: number;
  lcpMs: number;
  tbtMs: number;
  cls: number;
  speedIndexMs: number;
  serverMs: number;
  /** Bytes on the wire by Lighthouse's resource type, `total` included. */
  bytes: Record<string, number>;
  longTasks: number;
  longTasksMs: number;
}

interface Visit {
  status: number;
  /** Where the visit ended, after any redirect. */
  path: string;
  /** The requests to the DMS that failed. */
  failed: string[];
  heapBytes: number;
  heapAfterGcBytes: number;
}

interface Result extends DeclaredPage {
  /** The address measured; none when the seeded data holds no record for the page. */
  address?: string;
  visit?: Visit;
  /** The run of the median score. */
  median?: Run;
  /** The score of every run. */
  scores: number[];
  /** Why the page has no median. */
  error?: string;
}

/** What the visited pages show of the addresses of the pages only a link reaches. */
interface Seen {
  links: URL[];
  /** The first row of the first list each page loads, by page; none when it is empty. */
  rows: Map<string, string | undefined>;
}

/** Waits until no request started or ended for a second: the realtime stream of a page never ends. */
async function settle(page: Page, load: () => Promise<void>): Promise<void> {
  let last = Date.now();
  const touch = () => {
    last = Date.now();
  };
  page.on("request", touch).on("requestfinished", touch);
  await load();
  const limit = Date.now() + SETTLE_LIMIT_MS;
  touch();
  while (Date.now() - last < QUIET_MS && Date.now() < limit)
    await page.waitForTimeout(QUIET_MS / 10);
}

async function visit(
  context: BrowserContext,
  address: URL,
  slug: string,
  seen: Seen,
): Promise<Visit> {
  const page = await context.newPage();
  const failed: string[] = [];
  const lists: Promise<string | undefined>[] = [];
  let status = 0;
  page.on("response", (response) => {
    const { origin, pathname } = new URL(response.url());
    if (origin !== address.origin) return;
    if (response.status() >= FIRST_ERROR_STATUS)
      failed.push(`${response.status()} ${pathname}`);
    else if (pathname.endsWith("/list"))
      lists.push(
        response
          .json()
          .then((body) => RowsSchema.safeParse(body).data?.results[0]?._id)
          .catch(() => undefined),
      );
  });
  await settle(page, async () => {
    const answer = await page.goto(address.href, { timeout: LOAD_LIMIT_MS });
    status = answer?.status() ?? 0;
  });
  const devtools = await context.newCDPSession(page);
  const loaded = await devtools.send("Runtime.getHeapUsage");
  await devtools.send("HeapProfiler.collectGarbage");
  const collected = await devtools.send("Runtime.getHeapUsage");
  if (lists.length > 0) seen.rows.set(slug, await lists[0]);
  const links = await page
    .locator("a[href]")
    .evaluateAll((anchors) =>
      anchors.flatMap((anchor) =>
        anchor instanceof HTMLAnchorElement ? [anchor.href] : [],
      ),
    );
  seen.links.push(
    ...links
      .filter((link) => link.startsWith(address.origin))
      .map((link) => new URL(link)),
  );
  const { pathname } = new URL(page.url());
  await page.close();
  return {
    status,
    path: pathname,
    failed,
    heapBytes: loaded.usedSize,
    heapAfterGcBytes: collected.usedSize,
  };
}

/**
 * Gives the page's endless realtime request a low priority. Lighthouse waits
 * for every high-priority request to end, so without it each run would last
 * until the time limit.
 */
function deferRealtime(): void {
  const fetch = window.fetch.bind(window);
  window.fetch = (input, init) => {
    const url = input instanceof Request ? input.url : String(input);
    const isStream = url.endsWith("/api/realtime/connection");
    return fetch(input, isStream ? { ...init, priority: "low" } : init);
  };
}

/**
 * Where to open a page: its own path, or for a page the DMS only links to, the
 * first link to it. A `:id` nothing links to takes the first row of the closest
 * list page: `/plans` for `/plans/table/:id`, `/projects` for `/project/:id`.
 */
function addressOf({ slug, hidden }: DeclaredPage, seen: Seen) {
  const pattern = new RegExp(
    `^${slug
      .split("/")
      .map((part) => (part.startsWith(":") ? "[^/]+" : RegExp.escape(part)))
      .join("/")}$`,
  );
  const link = seen.links.find(({ pathname }) => pattern.test(pathname));
  if (hidden && link) return `${link.pathname}${link.search}`;
  if (!slug.includes(":")) return slug;
  const [parent = slug] = slug.split("/:");
  const [list] = [...seen.rows.keys()]
    .filter((path) => path.startsWith(parent) || parent.startsWith(`${path}/`))
    .sort((left, right) => right.length - left.length);
  const id = list && seen.rows.get(list);
  return id && slug.replace(/:[^/]+/, encodeURIComponent(id));
}

async function audit(address: URL, port: number): Promise<Run> {
  const result = await lighthouse(
    address.href,
    {
      port,
      logLevel: "error",
      onlyCategories: ["performance"],
      skipAudits: ["bf-cache"],
      disableFullPageScreenshot: true,
      ignoreStatusCode: true,
    },
    desktopConfig,
  );
  if (result?.lhr.runtimeError)
    throw new Error(`${address.href}: ${result.lhr.runtimeError.message}`);
  const { audits, categories } = ReportSchema.parse(result?.lhr);
  const { tasks } = audits["long-tasks"].details.debugData;
  return {
    score: Math.round(categories.performance.score * 100),
    fcpMs: audits["first-contentful-paint"].numericValue,
    lcpMs: audits["largest-contentful-paint"].numericValue,
    tbtMs: audits["total-blocking-time"].numericValue,
    cls: audits["cumulative-layout-shift"].numericValue,
    speedIndexMs: audits["speed-index"].numericValue,
    serverMs: audits["server-response-time"].numericValue,
    bytes: Object.fromEntries(
      audits["resource-summary"].details.items.map((item) => [
        item.resourceType,
        item.transferSize,
      ]),
    ),
    longTasks: tasks.length,
    longTasksMs: tasks.reduce((sum, task) => sum + task.duration, 0),
  };
}

const ms = (value: number) => value.toFixed(0);
const kb = (bytes = 0) => (bytes / 1024).toFixed(0);
const mb = (bytes: number) => (bytes / 1024 ** 2).toFixed(1);

function noteOf({ address, slug, visit: seen, scores, error }: Result): string {
  if (error) return error;
  if (!address || !seen) return "no record to open it with";
  return [
    ...(address === slug ? [] : [`opened at \`${address}\``]),
    ...(seen.path === address.split("?")[0]
      ? []
      : [`ends on \`${seen.path}\``]),
    ...(seen.status < FIRST_ERROR_STATUS ? [] : [`answers ${seen.status}`]),
    ...(seen.failed.length ? [`${seen.failed.length} failed requests`] : []),
    `runs ${scores.join(", ")}`,
  ].join("; ");
}

function table(results: Result[]): string {
  const head = [
    "Page",
    "Score",
    "FCP ms",
    "LCP ms",
    "TBT ms",
    "CLS",
    "Speed Index ms",
    "Server ms",
    ...BYTE_TYPES.map((type) => `${type} KB`),
    "other KB",
    "total KB",
    "Heap MB",
    "after GC MB",
    "Long tasks",
    "Long tasks ms",
    "Notes",
  ];
  const rows = results.map((result) => {
    const { median: run, visit: seen } = result;
    if (!run || !seen)
      return [
        `\`${result.slug}\``,
        ...head.slice(2).map(() => "–"),
        noteOf(result),
      ];
    return [
      `\`${result.slug}\``,
      `**${run.score}**`,
      ms(run.fcpMs),
      ms(run.lcpMs),
      ms(run.tbtMs),
      run.cls.toFixed(3),
      ms(run.speedIndexMs),
      ms(run.serverMs),
      ...BYTE_TYPES.map((type) => kb(run.bytes[type])),
      kb(run.bytes["other"]),
      kb(run.bytes["total"]),
      mb(seen.heapBytes),
      mb(seen.heapAfterGcBytes),
      String(run.longTasks),
      ms(run.longTasksMs),
      noteOf(result),
    ];
  });
  return [head, head.map(() => "---"), ...rows]
    .map((cells) => `| ${cells.join(" | ")} |`)
    .join("\n");
}

function report(url: string, runs: number, results: Result[]): string {
  const measured = results.filter((result) => result.median);
  const under = measured
    .filter((result) => (result.median?.score ?? 0) < GOOD_SCORE)
    .sort(
      (left, right) => (left.median?.score ?? 0) - (right.median?.score ?? 0),
    );
  const byModule = Map.groupBy(results, (result) => result.module);
  return [
    `# Pages of ${url}`,
    `${results.length} pages declared, ${measured.length} measured, ${under.length} under ${GOOD_SCORE}. Median of ${runs} Lighthouse desktop runs on ${cpus().length} × ${cpus()[0]?.model ?? "unknown CPU"}, ${new Date().toISOString()}.`,
    `## Under ${GOOD_SCORE}`,
    under.length ? table(under) : "None.",
    ...[...byModule].flatMap(([module, pages]) => [
      `## ${module} (${pages.length})`,
      table(pages),
    ]),
  ].join("\n\n");
}

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    runs: { type: "string", default: "3" },
    module: { type: "string" },
  },
});
const [url, session, out] = positionals;
const runs = Number(values.runs);
if (!url || !session || !out || !Number.isInteger(runs) || runs < 1) {
  console.error(USAGE);
  process.exit(2);
}

const profile = mkdtempSync(join(tmpdir(), "page-perf-"));
const context = await chromium.launchPersistentContext(profile, {
  args: ["--remote-debugging-port=0"],
  viewport: DESKTOP,
});
const [port] = readFileSync(join(profile, "DevToolsActivePort"), "utf8").split(
  "\n",
);

async function measure(page: DeclaredPage, seen: Seen): Promise<Result> {
  const address = addressOf(page, seen);
  const result: Result = { ...page, address, scores: [] };
  if (!address) return result;
  const target = new URL(address, url);
  try {
    result.visit = await visit(context, target, page.slug, seen);
    const audits: Run[] = [];
    while (audits.length < runs) audits.push(await audit(target, Number(port)));
    result.scores = audits.map(({ score }) => score);
    result.median = audits.toSorted((a, b) => a.score - b.score)[
      Math.floor((runs - 1) / 2)
    ];
  } catch (error) {
    result.error = String(error).split("\n")[0];
  }
  return result;
}

const results: Result[] = [];
try {
  await context.addInitScript(deferRealtime);
  await context.addCookies(sessionCookies(session));
  const pages = (await declaredPages(context.request, url)).filter(
    ({ module }) => !values.module || module === values.module,
  );
  const seen: Seen = { links: [], rows: new Map() };
  const ordered = [
    ...pages.filter(({ slug }) => !slug.includes(":")),
    ...pages.filter(({ slug }) => slug.includes(":")),
  ];
  for (const page of ordered) {
    const result = await measure(page, seen);
    results.push(result);
    console.log(`${page.slug}  ${result.scores.join(" ") || noteOf(result)}`);
    if (result.visit?.path === "/auth" && !page.slug.startsWith("/auth"))
      throw new Error("the session ended");
  }
} finally {
  await context.storageState({ path: session });
  await context.close();
  rmSync(profile, { recursive: true });
}
writeFileSync(
  `${out}.json`,
  `${JSON.stringify({ url, runs, results }, null, 2)}\n`,
);
writeFileSync(`${out}.md`, `${report(url, runs, results)}\n`);
