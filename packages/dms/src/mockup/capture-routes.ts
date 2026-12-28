import {
  Context,
  Controller,
  Delete,
  Get,
  HTTPResult,
  Parameter,
  Put,
  RawBody,
  type RequestContext,
} from "@antelopejs/interface-api";
import {
  captureUpdatedAt,
  deleteCapture,
  MAX_CAPTURE_BYTES,
  parseCardScheme,
  readCapture,
  writeCapture,
} from "./capture";
import { firstPageDrawing } from "./capture-drawing";
import type { DesignOperations } from "./design-routes";
import { MOCKUP_API } from "./fixtures";
import { pageIdSchema, parseMockupName } from "./model";
import { MockupOwnerController } from "./owner-controller";
import { notFound } from "./refusals";
import { projectDefinitions, readSpecFile, withSpecLock } from "./source";
import type { MockupStore } from "./store";

const HTTP_BAD_REQUEST = 400;
const HTTP_CONFLICT = 409;
const HTTP_UNPROCESSABLE = 422;
const CAPTURE_CACHE_CONTROL = "private, max-age=31536000, immutable";

function schemeOf(context: RequestContext) {
  const scheme = parseCardScheme(context.url.searchParams.get("scheme"));
  if (!scheme) throw refused(HTTP_BAD_REQUEST, "capture_scheme_missing");
  return scheme;
}

function refused(status: number, key: string): HTTPResult {
  return new HTTPResult(status, { message: `$dms.refusals.mockup.${key}` });
}

/**
 * The routes of the images a mockup keeps of its first page, one per colour
 * scheme, which the Mockups page's cards show: the dashboard uploads them, a
 * card reads one. `dmsVersion` is the running DMS version each upload is
 * stamped with. Development only, and platform owners only, like the rest of
 * the mockup API.
 */
export function registerCaptureRoutes(
  store: MockupStore,
  design: Pick<DesignOperations, "fingerprint">,
  dmsVersion: () => string,
) {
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
    /**
     * Keeps the body, a WebP or a PNG, as the image of colour scheme
     * `?scheme=` of the mockup's first page `?page=`, drawn in locale
     * `?locale=` from the spec whose digest `?drawing=` is, which the
     * mockup's state names, with the design whose fingerprint `?design=` is,
     * which the design read names. A spec or a design changed since is
     * refused with a 409. The other scheme's image stays.
     */
    @Put(":name/capture")
    async upload(
      @Parameter("name") rawName: string,
      @RawBody(MAX_CAPTURE_BYTES) bytes: Buffer,
      @Context() context: RequestContext,
    ): Promise<{ capturedAt: string }> {
      await this.assertOwner();
      const name = nameOf(rawName);
      const scheme = schemeOf(context);
      const locale = context.url.searchParams.get("locale");
      if (!locale) throw refused(HTTP_BAD_REQUEST, "capture_locale_missing");
      const page = pageIdSchema.safeParse(context.url.searchParams.get("page"));
      if (!page.success)
        throw refused(HTTP_BAD_REQUEST, "capture_page_missing");
      const drawing = context.url.searchParams.get("drawing");
      if (!drawing) throw refused(HTTP_BAD_REQUEST, "capture_drawing_missing");
      const drawnWith = context.url.searchParams.get("design");
      if (!drawnWith) throw refused(HTTP_BAD_REQUEST, "capture_design_missing");
      const written = await withSpecLock(mockupsDir, name, async () => {
        const spec = await readSpecFile(mockupsDir, name);
        if (spec.kind === "missing") return notFound("mockup");
        if (spec.kind === "refused") {
          return new HTTPResult(HTTP_UNPROCESSABLE, { message: spec.reason });
        }
        const current = firstPageDrawing(
          spec.text,
          await projectDefinitions(mockupsDir),
        );
        if (current?.page !== page.data) {
          return refused(HTTP_CONFLICT, "capture_not_first_page");
        }
        const drawnNow = await design.fingerprint(name);
        if (current.drawing !== drawing || drawnNow !== drawnWith) {
          return refused(HTTP_CONFLICT, "capture_stale");
        }
        const shows = {
          ...current,
          design: drawnWith,
          dms: dmsVersion(),
          locale,
        };
        if (!(await writeCapture(mockupsDir, name, scheme, bytes, shows))) {
          return refused(HTTP_BAD_REQUEST, "capture_not_image");
        }
        return captureUpdatedAt(mockupsDir, name, scheme);
      });
      if (!(written instanceof Date)) throw written ?? notFound("mockup");
      return { capturedAt: written.toISOString() };
    }

    /** The stored image of colour scheme `?scheme=`, with its own type. */
    @Get(":name/capture")
    async download(
      @Parameter("name") rawName: string,
      @Context() context: RequestContext,
    ): Promise<void> {
      await this.assertOwner();
      const name = nameOf(rawName);
      const stored = await readCapture(mockupsDir, name, schemeOf(context));
      if (!stored) throw notFound("capture");
      context.response.addHeader("Cache-Control", CAPTURE_CACHE_CONTROL);
      context.response.addHeader("X-Content-Type-Options", "nosniff");
      context.response.getWriteStream(stored.contentType).end(stored.bytes);
    }

    /** Removes the image of colour scheme `?scheme=` and its record; the other scheme's stays, and one that is not there is no error. */
    @Delete(":name/capture")
    async remove(
      @Parameter("name") rawName: string,
      @Context() context: RequestContext,
    ): Promise<{ deleted: true }> {
      await this.assertOwner();
      const name = nameOf(rawName);
      const scheme = schemeOf(context);
      await withSpecLock(mockupsDir, name, () =>
        deleteCapture(mockupsDir, name, scheme),
      );
      return { deleted: true };
    }
  }
  return MockupCaptureController;
}
