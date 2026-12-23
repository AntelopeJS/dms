import {
  Controller,
  Delete,
  HTTPResult,
  JSONBody,
  Parameter,
  Post,
} from "@antelopejs/interface-api";
import { z } from "zod";
import {
  endBuildRun,
  type MockupBuildRun,
  pagesToBuild,
  retryBuildPages,
  startBuildRun,
} from "./build-run";
import { registerBuiltPagesRoute } from "./built-pages";
import { MOCKUP_API } from "./fixtures";
import { MockupOwnerController } from "./owner-controller";
import { nameOf, notFound } from "./refusals";
import type { MockupStore } from "./store";

const HTTP_BAD_REQUEST = 400;
const HTTP_CONFLICT = 409;

const pagesBodySchema = z
  .object({
    pages: z
      .array(z.string())
      .min(1)
      .transform((ids) => new Set(ids)),
  })
  .strict();

function pagesOf(body: unknown): ReadonlySet<string> {
  const parsed = pagesBodySchema.safeParse(body);
  if (parsed.success) return parsed.data.pages;
  throw new HTTPResult(HTTP_BAD_REQUEST, { message: parsed.error.message });
}

function conflict(
  message: `$dms.refusals.mockup.${string}`,
  params?: Record<string, string>,
): HTTPResult {
  return new HTTPResult(HTTP_CONFLICT, {
    message,
    ...(params && { params }),
  });
}

/**
 * The routes the Studio's build page starts, runs again and ends a build
 * through, and reads the app's pages through. The agent reads the build and
 * reports its pages with the MCP tools, and the viewers follow it on the
 * mockup's events.
 */
export function registerBuildRoutes(store: MockupStore) {
  const { mockupsDir } = store;
  registerBuiltPagesRoute(store);
  class MockupBuildController extends Controller(
    MOCKUP_API,
    MockupOwnerController,
  ) {
    /** Starts a build of the `pages` of the body, which approves them. */
    @Post(":name/build")
    async start(
      @Parameter("name") rawName: string,
      @JSONBody() body: unknown,
    ): Promise<MockupBuildRun> {
      const owner = await this.owner();
      const name = nameOf(rawName);
      const ids = pagesOf(body);
      const state = await store.state(name);
      if (!state) throw notFound("mockup");
      const pages = pagesToBuild(state.pages, ids);
      if ("kind" in pages) {
        throw pages.kind === "unknown_page"
          ? conflict("$dms.refusals.mockup.build_page_unknown")
          : conflict("$dms.refusals.mockup.build_sync_first", {
              pages: pages.titles.join(", "),
            });
      }
      const started = await startBuildRun(mockupsDir, name, pages, owner.name);
      if (started.kind === "saved") return started.run;
      throw conflict("$dms.refusals.mockup.build_running");
    }

    /** Has the `pages` of the body wait for the agent again. */
    @Post(":name/build/retry")
    async retry(
      @Parameter("name") rawName: string,
      @JSONBody() body: unknown,
    ): Promise<MockupBuildRun> {
      await this.assertOwner();
      const name = nameOf(rawName);
      const retried = await retryBuildPages(mockupsDir, name, pagesOf(body));
      if (retried.kind === "saved") return retried.run;
      throw retried.kind === "no_run"
        ? notFound("build")
        : conflict("$dms.refusals.mockup.build_page_unknown");
    }

    /** Ends the build, over or not: an agent that still works on it is told at its next report. */
    @Delete(":name/build")
    async end(@Parameter("name") rawName: string): Promise<{ ok: true }> {
      await this.assertOwner();
      await endBuildRun(mockupsDir, nameOf(rawName));
      return { ok: true };
    }
  }
  return MockupBuildController;
}
