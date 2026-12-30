import { z } from "zod";
import {
  BrowserFailureSchema,
  defineTool,
  textResult,
  type McpToolResult,
} from "../tool";
import { prepareVerification } from "../mockup-verify";
import { mockupArgument, withMockup } from "./mockup-support";
import { dashboardOrigin } from "./page-verify";

/** `mockup_verify`: draws a mockup's pages in the Studio and reports what is wrong with them. */
export const mockupVerifyTool = defineTool({
  name: "mockup_verify",
  title: "Verify what the Studio draws of a mockup",
  description:
    "Opens a mockup's pages in the dashboard's /studio viewer, at the desktop width on sample data, in a headless Chromium signed in as the platform owner (page_verify's engine), and reports what is wrong with what the Studio drew. Run it after mockup_write_spec or mockup_patch_spec: a spec that validates can still draw badly. page is one page id of the spec; without it every page is drawn, one after the other. Answers a JSON text block { ok, mockup, failures, contrast, pages } then one PNG image per page that has a screenshot. ok is false when any page has a finding, a top-level failure stands, or a contrast alert is an error; the call itself still succeeds. failures at the top names what stops the run from judging the whole mockup, such as a Health panel it could not read. contrast lists the design system's alerts once per run, as the Studio's Health panel does: { severity: error | warning, role, pair, message }. Per page: failures (one readable line per finding: read these first), console (errors and warnings of the Studio and the preview, each once with its count, text cut to 300 characters), failedRequests (a request that failed or answered 400 or more: its path for the dashboard's own origin, `other origin` for another), blocks (only the problem ones: empty, error, loading, needs_backend, or issue, a notice drawn in place of the block, with its issue key), sketches (refused: the compiler refused its markup or CSS, with its reason; or empty: drawn with nothing a reader sees), overflow (content wider than its block or than the preview frame, in pixels), warnings (the UI rules of the dms-page-design skill that the spec breaks and a program can tell: words joined by a separator character such as · or |, a sparkles icon in a sketch or a Composition, a coloured left border in a sketch's CSS, more than one filled primary header button; each line names the JSON pointer and the fix, and a warning never makes ok false) and screenshot (attached or the reason it is not). A block or a sketch is named by its JSON pointer in the spec, such as /pages/0/tree/2, when the spec has one. With page, the screenshot is always attached; without it, only a page with a finding gets one. The PNG is the preview frame at desktop width, at most 3000 px tall. The viewer runs on sample data, but a block of a registered page that a page extends is drawn as the real block and reads the project's data: with ai.analyst set to structure, a page that draws one keeps only the error class of its console errors and gets no screenshot. An unknown mockup or page id is refused before a browser starts. The first call installs Chromium (about 330 MB, once, in Playwright's browser cache). Development only.",
  effect: "read",
  input: z.object({
    name: mockupArgument,
    page: z
      .string()
      .optional()
      .describe(
        "A page id of the spec, such as 'home'. Leave it out to draw every page.",
      ),
  }),
  run: ({ name: raw, page }) =>
    withMockup(raw, async (name) => {
      const prepared = await prepareVerification(name, page);
      if (!prepared.ok) return textResult(prepared.message, true);
      try {
        const { verifyMockup } = await import("../mockup-verify/run");
        const { report, screenshots } = await verifyMockup({
          mockup: name,
          pages: prepared.pages,
          single: prepared.single,
          origin: dashboardOrigin(),
        });
        const answer: McpToolResult = {
          ...textResult(JSON.stringify(report)),
          images: screenshots.map((shot) => ({
            type: "image",
            data: shot.toString("base64"),
            mimeType: "image/png",
          })),
        };
        return answer;
      } catch (error) {
        return textResult(
          `mockup_verify could not run: ${BrowserFailureSchema.parse(error)}`,
          true,
        );
      }
    }),
});
