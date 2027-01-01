import {
  Context,
  Controller,
  Get,
  HTTPResult,
  Parameter,
  type RequestContext,
} from "@antelopejs/interface-api";
import { GetModel } from "@antelopejs/interface-database-decorators";
import {
  forEachTenantId,
  type MockupFeedback,
  MockupFeedbackModel,
} from "../../db";
import type { MockupName } from "../model";
import type { FetchedFeedback } from "../staging-fetch";
import { nameOf, notFound } from "../refusals";
import { readStagingFile } from "./reader";
import { STUDIO_STAGING_API } from "./routes";
import { isStudioToken } from "./token";

const HTTP_UNAUTHORIZED = 401;
const BEARER = /^Bearer\s+(\S+)$/i;

/** What `GET /api/studio/:name/feedback` answers: every comment, reply and answer of every workspace on the mockup. */
export interface StagingFeedbackFetch {
  feedback: FetchedFeedback[];
}

function fetchedOf(workspace: string, row: MockupFeedback): FetchedFeedback {
  return {
    workspace,
    id: row.key,
    kind: row.kind,
    text: row.text,
    at: row.updatedAt.toISOString(),
    ...(row.version !== undefined && { version: row.version }),
    ...(row.page !== undefined && { page: row.page }),
    ...(row.x !== undefined && { x: row.x }),
    ...(row.y !== undefined && { y: row.y }),
    ...(row.comment !== undefined && { comment: row.comment }),
    ...(row.question !== undefined && { question: row.question }),
  };
}

/** Every comment, reply and answer the members of every workspace wrote on `name`, each workspace's oldest first. */
async function everyFeedback(name: MockupName): Promise<FetchedFeedback[]> {
  const byWorkspace = new Map<string, FetchedFeedback[]>();
  await forEachTenantId(async (workspace) => {
    const rows = await GetModel(MockupFeedbackModel, workspace).listMockup(
      name,
    );
    byWorkspace.set(
      workspace,
      rows.map((row) => fetchedOf(workspace, row)),
    );
  });
  return [...byWorkspace.keys()]
    .sort()
    .flatMap((workspace) => byWorkspace.get(workspace) ?? []);
}

/**
 * `GET /api/studio/:name/feedback`, which the development Studio calls to
 * fetch every comment, reply and answer of the staging on a mockup the
 * staging shows. It takes no member's session: it answers the caller that
 * presents `token` as a bearer, and refuses any other with a 401.
 */
export function registerFeedbackFetch(mockupsDir: string, token: string) {
  class StudioFeedbackFetchController extends Controller(STUDIO_STAGING_API) {
    @Context()
    declare requestContext: RequestContext;

    @Get(":name/feedback")
    async feedback(
      @Parameter("name") rawName: string,
    ): Promise<StagingFeedbackFetch> {
      const header = this.requestContext.rawRequest.headers.authorization;
      if (!isStudioToken(header?.match(BEARER)?.[1], token)) {
        throw new HTTPResult(HTTP_UNAUTHORIZED, {
          message: "$dms.refusals.auth.unauthorized",
        });
      }
      const name = nameOf(rawName);
      if (!(await readStagingFile(mockupsDir, name))) throw notFound("mockup");
      return { feedback: await everyFeedback(name) };
    }
  }
  return StudioFeedbackFetchController;
}
