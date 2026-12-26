import { existsSync } from "node:fs";
import { ExportStatus } from "@antelopejs/interface-dms/base/types/export-status";
import axios from "axios";
import { expect } from "chai";
import { z } from "zod";
import { parseBody } from "./parse-body";
import type { ReplicaProcess } from "./replica-process";

const RunningExport = z.object({
  jobId: z.string(),
  userId: z.string(),
  localPath: z.string(),
});

export type RunningExport = z.infer<typeof RunningExport>;

const StatusBody = z.object({ status: z.enum(ExportStatus) });

/** Starts an export that holds in `replica` until a test lets it finish. */
export async function startExport(
  replica: ReplicaProcess,
): Promise<RunningExport> {
  const response = await axios.post(`${replica.baseUrl}/replica/export`);
  const running = parseBody(RunningExport, response);
  expect(existsSync(running.localPath), "no scratch file").to.equal(true);
  return running;
}

/** The status `replica` answers to the user who started the export. */
export async function exportStatusOf(
  replica: ReplicaProcess,
  { jobId, userId }: RunningExport,
): Promise<ExportStatus> {
  const response = await axios.get(`${replica.baseUrl}/replica/export`, {
    params: { jobId, userId },
  });
  return parseBody(StatusBody, response).status;
}
