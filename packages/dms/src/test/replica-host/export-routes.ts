import { randomUUID } from "node:crypto";
import { writeFile } from "node:fs/promises";
import {
  Context,
  Controller,
  Get,
  Post,
  type RequestContext,
} from "@antelopejs/interface-api";
import { GetModel } from "@antelopejs/interface-database-decorators";
import { UserModel } from "@antelopejs/interface-dms/auth/db";
import {
  type ExportJobStatus,
  getExportJobStatus,
  runExportJob,
} from "@antelopejs/interface-dms/base/export-jobs";
import { defined } from "../helpers/defined";
import { queryOf } from "./query";

const mayFinish = Promise.withResolvers<void>();

/** Makes a replica export a file when a test asks it to, and hold it. */
export class ReplicaExportController extends Controller("replica") {
  /** Answers once the file is written; the job waits for `finish-export`. */
  @Post("export")
  async export(
    @Context() ctx: RequestContext,
  ): Promise<{ jobId: string; userId: string; localPath: string }> {
    const users = GetModel(UserModel);
    const userId = randomUUID();
    await users.insert({ _id: userId, email: `${userId}@export.test` });
    const written = Promise.withResolvers<string>();
    const { jobId } = await runExportJob({
      ctx,
      user: defined(await users.get(userId)),
      scope: "replica-host",
      filename: "rows",
      extension: "csv",
      contentType: "text/csv",
      generate: async ({ localPath }) => {
        await writeFile(localPath, "name\nAda\n");
        written.resolve(localPath);
        await mayFinish.promise;
      },
    });
    return { jobId, userId, localPath: await written.promise };
  }

  /** The status of a job, as the user who started it reads it. */
  @Get("export")
  async exportStatus(@Context() ctx: RequestContext): Promise<ExportJobStatus> {
    const user = await GetModel(UserModel).get(queryOf(ctx, "userId"));
    return getExportJobStatus(ctx, defined(user), queryOf(ctx, "jobId"));
  }

  @Post("finish-export")
  async finishExport(): Promise<{ finished: true }> {
    mayFinish.resolve();
    return { finished: true };
  }
}
