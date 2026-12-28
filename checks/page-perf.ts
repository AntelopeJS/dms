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

const USAGE = `usage: node checks/page-perf.ts <url> <session.json> <out> [--runs 3] [--module <id>] [--page <slug>]...

Measures every page the DMS at <url> declares and writes <out>.json and <out>.md.
<session.json> is the Playwright storage state of a signed-in owner:
npx playwright open --save-storage=<session.json> <url>
The run renews it and writes it back: use it nowhere else meanwhile.
--page keeps only the pages it names; name the list page of a \`:id\` page too.

A visit warms each page and reads its heap, then Lighthouse's desktop preset
runs --runs times with an empty cache; the row is the run of the median score.
The scores follow this machine's CPU: run it on an idle machine, and compare
only runs of one machine.`;

const GOOD_SCORE = 90;
const GOOD_CLS = 0.1;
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
    "layout-shifts": z.object({
      details: z.object({
        items: z.array(
          z.object({
            score: z.number(),
            node: z.union([
              z.object({
                selector: z.string(),
                nodeLabel: z.string(),
                snippet: z.string(),
              }),
              z.object({ value: z.string() }),
            ]),
          }),
        ),
      }),
    }),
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

interface Shift {
  score: number;
  /** The element that moved the most, or Lighthouse's word that it is gone from the page. */
  element: string;
  text?: string;
  snippet?: string;
}

interface Run {
  score: number;
  fcpMs: number;
  lcpMs: number;
  tbtMs: number;
  cls: number;
  shifts: Shift[];
  speedIndexMs: number;
  serverMs: number;
  bytes: Record<string, number>;
  longTasks: number;
  longTasksMs: number;
}

interface Visit {
  status: number;
  finalPath: string;
  failedRequests: string[];
  heapBytes: number;
  heapAfterGcBytes: number;
}

interface Result extends DeclaredPage {
  address?: string;
  visit?: Visit;
  median?: Run;
  audits: Run[];
  error?: string;
}

interface Seen {
  links: URL[];
  firstListedId: Map<string, string | undefined>;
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
  const failedRequests: string[] = [];
  const lists: Promise<string | undefined>[] = [];
  let status = 0;
  page.on("response", (response) => {
    const { origin, pathname } = new URL(response.url());
    if (origin !== address.origin) return;
    if (response.status() >= FIRST_ERROR_STATUS)
      failedRequests.push(`${response.status()} ${pathname}`);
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
  if (lists.length > 0) seen.firstListedId.set(slug, await lists[0]);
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
    finalPath: pathname,
    failedRequests,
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
 * list page: `/plans` for `/plans/table/:id`, `/projects` for `/project/:id`. A
 * page of several parameters that nothing links to has no address.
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
  const [parent = slug, , ...others] = slug.split("/:");
  if (others.length > 0) return undefined;
  const [list] = [...seen.firstListedId.keys()]
    .filter((path) => path.startsWith(parent) || parent.startsWith(`${path}/`))
    .sort((left, right) => right.length - left.length);
  const id = list && seen.firstListedId.get(list);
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
    shifts: audits["layout-shifts"].details.items.map(({ score, node }) =>
      "value" in node
        ? { score, element: node.value }
        : {
            score,
            element: node.selector,
            text: node.nodeLabel.replaceAll(/\s+/g, " "),
            snippet: node.snippet,
          },
    ),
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

function noteOf({ address, slug, visit: seen, audits, error }: Result): string {
  if (error) return error;
  if (!address || !seen) return "no record to open it with";
  return [
    ...(address === slug ? [] : [`opened at \`${address}\``]),
    ...(seen.finalPath === address.split("?")[0]
      ? []
      : [`ends on \`${seen.finalPath}\``]),
    ...(seen.status < FIRST_ERROR_STATUS ? [] : [`answers ${seen.status}`]),
    ...(seen.failedRequests.length
      ? [`${seen.failedRequests.length} failed requests`]
      : []),
    `runs ${audits.map(({ score }) => score).join(", ")}`,
  ].join("; ");
}

function markdown(head: string[], rows: string[][]): string {
  return [head, head.map(() => "---"), ...rows]
    .map((cells) => `| ${cells.join(" | ")} |`)
    .join("\n");
}

/** The shifts of each page's worst run, because a shift can miss a run. */
function shiftTable(results: Result[]): string {
  const rows = results.flatMap(({ slug, audits }) => {
    const [worst] = audits.toSorted((left, right) => right.cls - left.cls);
    if (!worst || worst.cls < GOOD_CLS) return [];
    return [
      [
        `\`${slug}\``,
        audits.map(({ cls }) => cls.toFixed(3)).join(", "),
        worst.shifts
          .map(
            ({ score, element, text = "" }) =>
              `${score.toFixed(3)} \`${element}\` ${text.replaceAll("|", "\\|")}`,
          )
          .join("<br>"),
      ],
    ];
  });
  return rows.length
    ? markdown(["Page", "CLS of each run", "What moved in the worst run"], rows)
    : "None.";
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
  return markdown(head, rows);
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
    `## Layout shifts of ${GOOD_CLS} or more`,
    shiftTable(results),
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
    page: { type: "string", multiple: true },
  },
});
const [url, session, out] = positionals;
const runs = Number(values.runs);
if (!url || !session || !out || !Number.isInteger(runs) || runs < 1) {
  console.error(USAGE);
  process.exit(2);
}
const cookies = sessionCookies(session);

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
  const result: Result = { ...page, address, audits: [] };
  if (!address) return result;
  const target = new URL(address, url);
  try {
    result.visit = await visit(context, target, page.slug, seen);
    while (result.audits.length < runs)
      result.audits.push(await audit(target, Number(port)));
    result.median = result.audits.toSorted((a, b) => a.score - b.score)[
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
  await context.addCookies(cookies);
  const pages = (await declaredPages(context.request, url)).filter(
    ({ module, slug }) =>
      (!values.module || module === values.module) &&
      (!values.page || values.page.includes(slug)),
  );
  const seen: Seen = { links: [], firstListedId: new Map() };
  const ordered = [
    ...pages.filter(({ slug }) => !slug.includes(":")),
    ...pages.filter(({ slug }) => slug.includes(":")),
  ];
  for (const page of ordered) {
    const result = await measure(page, seen);
    results.push(result);
    console.log(`${page.slug}  ${noteOf(result)}`);
    if (result.visit?.finalPath === "/auth" && !page.slug.startsWith("/auth"))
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
