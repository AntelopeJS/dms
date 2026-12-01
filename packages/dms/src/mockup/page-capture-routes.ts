import {
  Context,
  Controller,
  Get,
  HTTPResult,
  JSONBody,
  Parameter,
  Put,
  type RequestContext,
} from "@antelopejs/interface-api";
import { z } from "zod";
import { etagMatches } from "./etag";
import { MOCKUP_API } from "./fixtures";
import { type MockupName, pageIdSchema } from "./model";
import { MockupOwnerController } from "./owner-controller";
import {
  MAX_PAGE_CAPTURE_BODY_BYTES,
  PageCaptureStore,
  pageCaptureCacheDir,
  parsePageCapture,
} from "./page-captures";
import { checkParam, nameOf, notFound } from "./refusals";
import { readSpecText } from "./source";
import type { MockupStore } from "./store";

const HTTP_BAD_REQUEST = 400;
const HTTP_NOT_MODIFIED = 304;

/** The browser keeps the answer, and asks the server whether it is still current before each use. */
const CAPTURES_CACHE_CONTROL = "private, no-cache";

const specPagesSchema = z.object({
  pages: z.array(z.object({ id: z.string() })),
});

/**
 * The routes of the images the Overview drew of a mockup's pages, which the
 * next browser draws them from: `PUT /:name/captures/:page` keeps one, and
 * `GET /:name/captures` answers every page's in one response, with an entity
 * tag a revalidation answers 304 to. Development only, and platform owners
 * only, like the rest of the mockup API: each handler asks once. The pages a
 * mockup has are the ids `spec.json` names, read from its text rather than
 * compiled, since the captures are read as the viewer connects and must not
 * wait for a compilation of a large spec: a spec that is not JSON for now
 * drops no capture and takes none.
 */
export function registerPageCaptureRoutes(
  store: MockupStore,
  captures = new PageCaptureStore(pageCaptureCacheDir(store.mockupsDir)),
) {
  async function pageIdsOf(name: MockupName) {
    const text = await readSpecText(store.mockupsDir, name);
    if (text === undefined) throw notFound("mockup");
    try {
      return new Set(
        specPagesSchema.parse(JSON.parse(text)).pages.map(({ id }) => id),
      );
    } catch {
      return undefined;
    }
  }

  class MockupPageCaptureController extends Controller(
    MOCKUP_API,
    MockupOwnerController,
  ) {
    /** The capture of every page the mockup still has. */
    @Get(":name/captures")
    async list(
      @Parameter("name") rawName: string,
      @Context() context: RequestContext,
    ): Promise<void> {
      await this.assertOwner();
      const name = nameOf(rawName);
      const view = await captures.view(name, await pageIdsOf(name));
      const { response } = context;
      response.addHeader("ETag", view.etag);
      response.addHeader("Cache-Control", CAPTURES_CACHE_CONTROL);
      if (etagMatches(context.rawRequest.headers["if-none-match"], view.etag)) {
        response.getWriteStream("application/json", HTTP_NOT_MODIFIED).end();
        return;
      }
      response.getWriteStream("application/json").end(view.json);
    }

    /** Keeps the body as the capture of `:page`: its key, height, blocks and image. */
    @Put(":name/captures/:page")
    async keep(
      @Parameter("name") rawName: string,
      @Parameter("page") rawPage: string,
      @JSONBody(MAX_PAGE_CAPTURE_BODY_BYTES) body: unknown,
    ): Promise<{ stored: true }> {
      await this.assertOwner();
      const name = nameOf(rawName);
      const page = checkParam(pageIdSchema, rawPage, "page");
      const capture = parsePageCapture(body);
      if (!capture) {
        throw new HTTPResult(HTTP_BAD_REQUEST, {
          message: "$dms.refusals.mockup.page_capture_invalid",
        });
      }
      if (!(await pageIdsOf(name))?.has(page)) throw notFound("page");
      await captures.put(name, page, capture);
      return { stored: true };
    }
  }
  return MockupPageCaptureController;
}
