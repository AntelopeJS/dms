import { randomUUID } from "node:crypto";
import { writeFile } from "node:fs/promises";
import {
  Context,
  Controller,
  Post,
  type RequestContext,
} from "@antelopejs/interface-api";
import { GetModel } from "@antelopejs/interface-database-decorators";
import { UserModel } from "@antelopejs/interface-dms/auth/db";
import { runExportJob } from "@antelopejs/interface-dms/base/export-jobs";
import { defined } from "../helpers/defined";

const mayFinish = Promise.withResolvers<void>();

/** Makes a replica export a file when a test asks it to, and hold it. */
export class ReplicaExportController extends Controller("replica") {
  /** Answers once the file is written; the job waits for `finish-export`. */
  @Post("export")
  async export(
    @Context() ctx: RequestContext,
  ): Promise<{ jobId: string; localPath: string }> {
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
    return { jobId, localPath: await written.promise };
  }

  @Post("finish-export")
  async finishExport(): Promise<{ finished: true }> {
    mayFinish.resolve();
    return { finished: true };
  }
}
