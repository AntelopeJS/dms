import { z } from "zod";
import { defaultMockupsDir, readBuildRun } from "../../mockup";
import { defineTool, jsonResult } from "../tool";
import { mockupArgument, withMockup } from "./mockup-support";

/** `mockup_build_run`: the build of a mockup the user started in the Studio. */
export const mockupBuildRunTool = defineTool({
  name: "mockup_build_run",
  title: "Mockup build",
  description:
    "Reads the build of a mockup the user started on the Studio's build page. Call it before you plan a build, and again before you end one. Answers { run }: { startedAt, startedBy, newsAt, pages: [{ id, title, state, at, path?, error? }] }, state one of waiting, building, checking, built, failed. The user ticked those pages and started the build: that is the approval of it, so write no plan to approve, and build the pages that are not built or failed, and no other page. id is the id of the page in spec.json; for the pages that extend one built page, the id of the first. Report each page with mockup_report_build. Nothing is approved when run is null, as no build was started from the Studio or the user ended it, or when every page was built or failed before you began: that build is over. Changes nothing.",
  effect: "read",
  input: z.object({ mockup: mockupArgument }),
  run: ({ mockup }) =>
    withMockup(mockup, async (name) => {
      const run = await readBuildRun(defaultMockupsDir(), name);
      if (!run) return jsonResult({ run: null });
      const { startedAt, startedBy, newsAt, pages } = run;
      return jsonResult({ run: { startedAt, startedBy, newsAt, pages } });
    }),
});
