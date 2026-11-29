import {
  Controller,
  HTTPResult,
  JSONBody,
  Parameter,
  Post,
} from "@antelopejs/interface-api";
import {
  MOCKUP_API,
  MockupOwnerController,
  nameOf,
  notFound,
} from "../../mockup";
import { dashboardOrigin } from "../tools/page-verify";
import { exportMockupPdf } from ".";
import { exportOptionsSchema } from "./plan";

const HTTP_BAD_REQUEST = 400;
const HTTP_INTERNAL_ERROR = 500;

/**
 * `POST /api/mockup/:name/export.pdf`, which the viewer's Export PDF button
 * calls: prints the mockup as `mockup_export_pdf` does, with the options of
 * its JSON body, and answers the PDF as a download. Development only, and
 * platform owners only, like the rest of the mockup API.
 */
export function registerMockupExportRoute(mockupsDir: string) {
  class MockupExportController extends Controller(
    MOCKUP_API,
    MockupOwnerController,
  ) {
    @Post(":name/export.pdf")
    async export(
      @Parameter("name") rawName: string,
      @JSONBody() body: unknown,
    ): Promise<void> {
      await this.assertOwner();
      const name = nameOf(rawName);
      const options = exportOptionsSchema.safeParse(body ?? {});
      if (!options.success) {
        throw new HTTPResult(HTTP_BAD_REQUEST, {
          message: options.error.message,
        });
      }
      const outcome = await exportMockupPdf({
        name,
        mockupsDir,
        origin: dashboardOrigin(),
        options: options.data,
      }).catch((error: unknown) => {
        throw new HTTPResult(HTTP_INTERNAL_ERROR, {
          message: `The export could not run: ${error instanceof Error ? error.message : String(error)}`,
        });
      });
      if (!outcome.ok) {
        throw outcome.reason === "no_mockup"
          ? notFound("mockup")
          : new HTTPResult(HTTP_BAD_REQUEST, { message: outcome.message });
      }
      const { response } = this.requestContext;
      response.addHeader(
        "Content-Disposition",
        `attachment; filename="${name}.pdf"`,
      );
      response.addHeader("Content-Length", String(outcome.pdf.length));
      response.addHeader(
        "Access-Control-Expose-Headers",
        "Content-Disposition, Content-Length",
      );
      response.getWriteStream("application/pdf").end(outcome.pdf);
    }
  }
  return MockupExportController;
}
