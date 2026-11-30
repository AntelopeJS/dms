import {
  Context,
  Controller,
  Get,
  HTTPResult,
  Parameter,
  Put,
  RawBody,
  type RequestContext,
} from "@antelopejs/interface-api";
import { z } from "zod";
import {
  captureUpdatedAt,
  MAX_CAPTURE_BYTES,
  readCapture,
  writeCapture,
} from "./capture";
import { MOCKUP_API } from "./fixtures";
import { pageIdSchema, parseMockupName } from "./model";
import { MockupOwnerController } from "./owner-controller";
import { notFound } from "./refusals";
import { readSpecText, withSpecLock } from "./source";
import type { MockupStore } from "./store";

const HTTP_BAD_REQUEST = 400;
const HTTP_CONFLICT = 409;
const CAPTURE_CACHE_CONTROL = "private, max-age=31536000, immutable";

const firstPageSchema = z
  .object({ pages: z.array(z.object({ id: z.string() })).min(1) })
  .catch({ pages: [{ id: "" }] });

/** The id of the first page of a spec's text, or an empty string when it names none. */
function firstPageOf(spec: string): string {
  try {
    return firstPageSchema.parse(JSON.parse(spec)).pages[0]?.id ?? "";
  } catch {
    return "";
  }
}

function refused(status: number, key: string): HTTPResult {
  return new HTTPResult(status, { message: `$dms.refusals.mockup.${key}` });
}

/**
 * The routes of the image a mockup keeps of its first page, which the
 * Mockups page's cards show: the Overview uploads it, a card reads it.
 * Development only, and platform owners only, like the rest of the mockup
 * API.
 */
export function registerCaptureRoutes(store: MockupStore) {
  const { mockupsDir } = store;

  function nameOf(raw: string) {
    const name = parseMockupName(raw);
    if (!name) throw notFound("mockup");
    return name;
  }

  class MockupCaptureController extends Controller(
    MOCKUP_API,
    MockupOwnerController,
  ) {
    /** Keeps the body, a WebP or a PNG, as the image of the mockup's first page `?page=`. */
    @Put(":name/capture")
    async upload(
      @Parameter("name") rawName: string,
      @RawBody(MAX_CAPTURE_BYTES) bytes: Buffer,
      @Context() context: RequestContext,
    ): Promise<{ capturedAt: string }> {
      await this.assertOwner();
      const name = nameOf(rawName);
      const page = pageIdSchema.safeParse(context.url.searchParams.get("page"));
      if (!page.success)
        throw refused(HTTP_BAD_REQUEST, "capture_page_missing");
      const written = await withSpecLock(mockupsDir, name, async () => {
        const spec = await readSpecText(mockupsDir, name);
        if (spec === undefined) return notFound("mockup");
        if (firstPageOf(spec) !== page.data) {
          return refused(HTTP_CONFLICT, "capture_not_first_page");
        }
        if (!(await writeCapture(mockupsDir, name, bytes))) {
          return refused(HTTP_BAD_REQUEST, "capture_not_image");
        }
        return captureUpdatedAt(mockupsDir, name);
      });
      if (!(written instanceof Date)) throw written ?? notFound("mockup");
      return { capturedAt: written.toISOString() };
    }

    /** The stored image, with its own type. */
    @Get(":name/capture")
    async download(
      @Parameter("name") rawName: string,
      @Context() context: RequestContext,
    ): Promise<void> {
      await this.assertOwner();
      const stored = await readCapture(mockupsDir, nameOf(rawName));
      if (!stored) throw notFound("capture");
      context.response.addHeader("Cache-Control", CAPTURE_CACHE_CONTROL);
      context.response.addHeader("X-Content-Type-Options", "nosniff");
      context.response.getWriteStream(stored.contentType).end(stored.bytes);
    }
  }
  return MockupCaptureController;
}
