import { readFile } from "node:fs/promises";
import type { Writable } from "node:stream";
import { z } from "zod";
import { relayOnce } from "../mcp/bridge";
import { DoctorReportSchema, formatFinding } from "./findings";

const EXIT_CLEAN = 0;
const EXIT_FINDINGS = 1;
const EXIT_NO_REPORT = 2;

const CallAnswer = z.union([
  z.object({ error: z.object({ message: z.string() }) }),
  z.object({
    result: z.object({
      content: z.array(z.object({ text: z.string().optional() })),
      isError: z.boolean().optional(),
    }),
  }),
]);

function noReport(err: Writable, message: string): number {
  err.write(`dms-doctor: ${message}\n`);
  return EXIT_NO_REPORT;
}

async function credentialIsMissing(configPath: string): Promise<boolean> {
  try {
    await readFile(configPath, "utf8");
    return false;
  } catch {
    return true;
  }
}

/**
 * Runs the DMS doctor of a started project and prints one line per finding:
 * `<file>:<line>: <check> <subject>`. Prints nothing when the project is clean.
 *
 * @param configPath The bridge credential the DMS wrote, `{ url, token }`
 * @param out Where the findings go
 * @param err Where a failure to get a report goes
 * @returns The exit code: 0 clean, 1 findings, 2 no report (the credential is
 * missing, the backend does not answer or refuses, or the suppressions file does
 * not parse)
 */
export async function runDoctorCli(
  configPath: string,
  out: Writable,
  err: Writable,
): Promise<number> {
  if (await credentialIsMissing(configPath)) {
    return noReport(
      err,
      `no bridge credential at ${configPath}. Start the project with ajs project dev (with mcp.enabled on) and run this in its root.`,
    );
  }
  const request = JSON.stringify({
    jsonrpc: "2.0",
    id: 1,
    method: "tools/call",
    params: { name: "dms_doctor", arguments: {} },
  });
  let line: string;
  try {
    line = await relayOnce(configPath, request);
  } catch {
    return noReport(
      err,
      `the bridge credential at ${configPath} is unreadable.`,
    );
  }
  let answer: z.infer<typeof CallAnswer>;
  try {
    answer = CallAnswer.parse(JSON.parse(line));
  } catch {
    return noReport(err, `the backend answered something else: ${line}`);
  }
  if ("error" in answer) return noReport(err, answer.error.message);
  const text = answer.result.content.map(({ text }) => text ?? "").join("");
  if (answer.result.isError) return noReport(err, text);
  const report = DoctorReportSchema.safeParse(JSON.parse(text));
  if (!report.success) {
    return noReport(err, `the backend answered no doctor report: ${text}`);
  }
  for (const finding of report.data.findings) {
    out.write(`${formatFinding(finding)}\n`);
  }
  return report.data.findings.length === 0 ? EXIT_CLEAN : EXIT_FINDINGS;
}
