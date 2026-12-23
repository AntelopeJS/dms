import { z } from "zod";
import {
  BUILD_REPORTS,
  type BuildReport,
  defaultMockupsDir,
  MAX_BUILD_ERROR,
  relativeRouteSchema,
  reportBuildPage,
} from "../../mockup";
import { defineTool, jsonResult, textResult } from "../tool";
import { mockupArgument, withMockup } from "./mockup-support";

/** `mockup_report_build`: how far the agent is with one page of a build. */
export const mockupReportBuildTool = defineTool({
  name: "mockup_report_build",
  title: "Report a mockup page's build",
  description:
    "Says how far you are with one page of the build the user started in the Studio, which shows it live. Call it with state building before the first thing you write for the page, its models and modules included; checking when you verify it; built once it passes, with path, which the Studio links the page to; failed, with error, when you leave it: error says in one or two sentences what is wrong and what the user can do. The page may go back to building when a check fails. When a step takes more than about three minutes, call it again with the same state: the Studio tells the user you may have stopped after five minutes without news. Answers { ok, waiting }, waiting the ids of the pages no one took yet. An error answer that says there is no build means the user ended it: stop, and tell them what you wrote so far. Writes only mockups/<mockup>/build.json.",
  effect: "builder",
  input: z.object({
    mockup: mockupArgument,
    page: z.string().describe("The page's id, from mockup_build_run."),
    state: z.enum(BUILD_REPORTS),
    error: z
      .string()
      .trim()
      .min(1)
      .max(MAX_BUILD_ERROR)
      .optional()
      .describe("What went wrong, for failed only."),
    path: relativeRouteSchema
      .optional()
      .describe(
        "The page's route in the app, as list_pages answers it, such as /shop/orders. For built only.",
      ),
  }),
  run: ({ mockup, page, state, error, path }) =>
    withMockup(mockup, async (name) => {
      let report: BuildReport;
      if (state === "built") {
        report = { page, state, ...(path !== undefined && { path }) };
      } else if (state !== "failed") report = { page, state };
      else if (error !== undefined) report = { page, state, error };
      else return textResult("error: say what went wrong with the page", true);
      const reported = await reportBuildPage(defaultMockupsDir(), name, report);
      if (reported.kind === "saved") {
        return jsonResult({
          ok: true,
          waiting: reported.run.pages
            .filter((other) => other.state === "waiting")
            .map(({ id }) => id),
        });
      }
      return textResult(
        reported.kind === "no_run"
          ? `Mockup "${name}" has no build: the user ended it, or never started one in the Studio. Build nothing more for it unless the user asked you to in this conversation, and report nothing.`
          : `The user did not tick page "${page}" for this build. Call mockup_build_run to list its pages, and build no other.`,
        true,
      );
    }),
});
