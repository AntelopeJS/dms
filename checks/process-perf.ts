import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";
import { parseArgs } from "node:util";
import { request } from "playwright-core";
import { declaredPages, sessionCookies } from "./dms-pages.ts";

const USAGE = `usage: node checks/process-perf.ts <url> <session.json> <out> --process <name>=<pid>... [--requests 1000] [--concurrency 8]

Samples the RAM and CPU of the processes of the DMS at <url>, each with its
children, and writes <out>.json and <out>.md: at rest, while --requests document
requests go round the declared pages, then at rest again. <session.json> is the
one page-perf.ts takes. It reads /proc, so run it on the Linux machine that
serves the DMS, right after a start for a true rest.`;

const REST_MS = 20_000;
const SAMPLE_MS = 500;
/** USER_HZ is 100 on every architecture Node runs on. */
const MS_PER_TICK = 10;
const PAGE_BYTES = Number(execFileSync("getconf", ["PAGESIZE"]));

interface Usage {
  rssBytes: number;
  /** CPU time since the start, that of ended children included. */
  cpuMs: number;
}

interface PhaseUsage {
  phase: string;
  process: string;
  peakRssBytes: number;
  endRssBytes: number;
  /** Mean share of one core over the phase. */
  cpuPercent: number;
  cpuMs: number;
}

/** What a process and all its descendants use now, their RSS added up. */
function usageOf(root: number): Usage {
  const processes = readdirSync("/proc")
    .filter((name) => /^\d+$/.test(name))
    .flatMap((name) => {
      try {
        const stat = readFileSync(`/proc/${name}/stat`, "utf8");
        const fields = stat.slice(stat.lastIndexOf(")") + 2).split(" ");
        const number = (index: number) => Number(fields[index]);
        const ticks = number(11) + number(12) + number(13) + number(14);
        return [
          {
            pid: Number(name),
            parent: number(1),
            cpuMs: ticks * MS_PER_TICK,
            rssBytes: number(21) * PAGE_BYTES,
          },
        ];
      } catch {
        return [];
      }
    });
  const tree = processes.filter(({ pid }) => pid === root);
  if (tree.length === 0) throw new Error(`no process ${root}`);
  for (const { pid } of tree)
    tree.push(...processes.filter(({ parent }) => parent === pid));
  return {
    rssBytes: tree.reduce((sum, { rssBytes }) => sum + rssBytes, 0),
    cpuMs: tree.reduce((sum, { cpuMs }) => sum + cpuMs, 0),
  };
}

/** Samples every process until `work` ends. */
async function sampled(
  phase: string,
  processes: Map<string, number>,
  work: Promise<void>,
): Promise<PhaseUsage[]> {
  const usages = () =>
    [...processes].map(([name, pid]) => ({ name, ...usageOf(pid) }));
  const start = performance.now();
  const samples = [usages()];
  let working = true;
  const ended = work.finally(() => {
    working = false;
  });
  while (working) {
    await Promise.race([sleep(SAMPLE_MS), ended]);
    samples.push(usages());
  }
  const elapsed = performance.now() - start;
  return [...processes.keys()].map((process) => {
    const own = samples.flat().filter(({ name }) => name === process);
    const cpuMs = (own.at(-1)?.cpuMs ?? 0) - (own[0]?.cpuMs ?? 0);
    return {
      phase,
      process,
      peakRssBytes: Math.max(...own.map(({ rssBytes }) => rssBytes)),
      endRssBytes: own.at(-1)?.rssBytes ?? 0,
      cpuPercent: (cpuMs / elapsed) * 100,
      cpuMs,
    };
  });
}

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    process: { type: "string", multiple: true, default: [] },
    requests: { type: "string", default: "1000" },
    concurrency: { type: "string", default: "8" },
  },
});
const [url, session, out] = positionals;
const requests = Number(values.requests);
const concurrency = Number(values.concurrency);
const processes = new Map(
  values.process.map((entry) => {
    const [name = "", pid] = entry.split("=");
    return [name, Number(pid)];
  }),
);
if (!url || !session || !out || !processes.size || !requests || !concurrency) {
  console.error(USAGE);
  process.exit(2);
}

const api = await request.newContext({
  storageState: { cookies: sessionCookies(session), origins: [] },
});
const times: number[] = [];
const failed: string[] = [];
const phases: PhaseUsage[] = [];
try {
  const slugs = (await declaredPages(api, url)).flatMap(({ slug }) =>
    slug.includes(":") ? [] : [slug],
  );
  let sent = 0;
  const client = async () => {
    while (sent < requests) {
      const slug = slugs[sent % slugs.length] ?? "/";
      sent += 1;
      const start = performance.now();
      const answer = await api.get(new URL(slug, url).href);
      times.push(performance.now() - start);
      if (!answer.ok()) failed.push(`${answer.status()} ${slug}`);
      await answer.dispose();
    }
  };
  const load = async () => {
    await Promise.all(Array.from({ length: concurrency }, client));
  };
  phases.push(...(await sampled("idle", processes, sleep(REST_MS))));
  phases.push(...(await sampled("load", processes, load())));
  phases.push(
    ...(await sampled(`after ${requests} requests`, processes, sleep(REST_MS))),
  );
} finally {
  await api.storageState({ path: session });
  await api.dispose();
}

times.sort((left, right) => left - right);
const percentile = (share: number) =>
  Math.round(times[Math.ceil(times.length * share) - 1] ?? 0);
const mb = (bytes: number) => (bytes / 1024 ** 2).toFixed(0);
const answers = {
  requests,
  concurrency,
  p50Ms: percentile(0.5),
  p95Ms: percentile(0.95),
  failed: [...new Set(failed)],
};
writeFileSync(
  `${out}.json`,
  `${JSON.stringify({ url, answers, phases }, null, 2)}\n`,
);
writeFileSync(
  `${out}.md`,
  [
    `# Processes of ${url}`,
    "",
    `${requests} document requests, ${concurrency} at a time: p50 ${answers.p50Ms} ms, p95 ${answers.p95Ms} ms, ${failed.length} failed${failed.length ? ` (${answers.failed.join(", ")})` : ""}.`,
    "",
    "| Process | Phase | RSS at the end MB | Peak RSS MB | CPU % of one core | CPU s |",
    "| --- | --- | --- | --- | --- | --- |",
    ...phases.map(
      (row) =>
        `| ${row.process} | ${row.phase} | ${mb(row.endRssBytes)} | ${mb(row.peakRssBytes)} | ${row.cpuPercent.toFixed(1)} | ${(row.cpuMs / 1000).toFixed(1)} |`,
    ),
    "",
  ].join("\n"),
);
