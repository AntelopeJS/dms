import { z } from "zod";
import { DEFAULT_CLIENT_BASE_URL, getClientBaseUrl } from "../../config";
import { redactVerifyReport } from "../page-verify/redact-report";
import { NAMED_VIEWPORTS } from "../page-verify/report";
import {
  BrowserFailureSchema,
  defineTool,
  type McpToolResult,
  textResult,
} from "../tool";

const MAX_PAGES = 10;

/** The dashboard the headless browser opens pages in, without a trailing slash. */
export function dashboardOrigin(): string {
  return (getClientBaseUrl() ?? DEFAULT_CLIENT_BASE_URL).replace(/\/+$/, "");
}
const MAX_VIEWPORTS = 4;
const MIN_SIDE_PX = 240;
const MAX_SIDE_PX = 3_840;

const ViewportSchema = z.union([
  z.enum(["desktop", "mobile"]).transform((name) => NAMED_VIEWPORTS[name]),
  z.object({
    name: z.string().min(1).max(40),
    width: z.number().int().min(MIN_SIDE_PX).max(MAX_SIDE_PX),
    height: z.number().int().min(MIN_SIDE_PX).max(MAX_SIDE_PX),
  }),
]);

const PageVerifyInput = z.object({
  page: z
    .union([
      z.string().min(1),
      z.array(z.string().min(1)).min(1).max(MAX_PAGES),
    ])
    .describe(
      "The page to open, or a list of them: its route as list_pages answers it (a concrete one for a route with `:params`, such as `/orders/42`), or its full id.",
    ),
  role: z
    .string()
    .optional()
    .describe(
      "The role to open the pages as, by name or id: a member holding only that role is signed in. `owner` (the default) signs the platform owner in.",
    ),
  viewports: z
    .array(ViewportSchema)
    .min(1)
    .max(MAX_VIEWPORTS)
    .optional()
    .describe(
      "Window sizes to render at: `desktop` (1440×900), `mobile` (390×844) or `{name, width, height}`. Default: desktop and mobile.",
    ),
  mockup: z
    .string()
    .optional()
    .describe(
      "A mockup under `mockups/<name>/` to compare each page with, block by block.",
    ),
  mockupPage: z
    .string()
    .optional()
    .describe(
      "The mockup page id to compare with. Default: the mockup's first page.",
    ),
});

async function verified(
  args: z.infer<typeof PageVerifyInput>,
  { tool, submit }: { tool: string; submit: boolean },
): Promise<McpToolResult> {
  const { verifyPages } = await import("../page-verify");
  try {
    const report = await verifyPages({
      pages: Array.isArray(args.page) ? args.page : [args.page],
      ...(args.role !== undefined && { role: args.role }),
      viewports: args.viewports ?? Object.values(NAMED_VIEWPORTS),
      ...(args.mockup !== undefined && {
        mockup: {
          name: args.mockup,
          ...(args.mockupPage !== undefined && { page: args.mockupPage }),
        },
      }),
      submit,
      origin: dashboardOrigin(),
    });
    return textResult(JSON.stringify(redactVerifyReport(report)), !report.ok);
  } catch (error) {
    return textResult(
      `${tool} could not run: ${BrowserFailureSchema.parse(error)}`,
      true,
    );
  }
}

const verifyPageTool = defineTool({
  name: "page_verify",
  title: "Verify pages in a browser",
  description:
    "Opens each page in a headless Chromium signed in as a role and answers a JSON report: `ok`, then per page `failures` (one line per failed check: read these first), the render at each viewport, read from the page's DOM (every block present and visible, sideways scrolling, overlapping blocks, values still marked as sample data with data-fixture), the data state of each table, chart and KPI (`ok`, `empty`, `error`, `loading`, `needs_backend`), console errors (by their error class only) and failed requests (`other origin` for another origin, and their path only when a block of the run reads it), interactions (links answer, tabs select, sort and search respond, forms open and validate on an empty submit; each control named by its kind and an ordinal, `tab #2`, never by the text the page shows) and, for every role of the workspace, whether the page opens as the role's grants say. With `mockup`, each mockup block is paired with a page block (a Composition whose `builtBy` names a custom component with the block drawing that component, a missing one reported as a broken link), and the report's top-level `failures` names each catalog module the mockup lists that the backend does not run, with the command that adds it. No screenshot is taken, of the page or of the mockup, since either can show the values of rows. Every write the page tries is held back; page_verify_submit lets them through. The first call installs Chromium (about 330 MB, once, in Playwright's browser cache). Development only.",
  effect: "read",
  input: PageVerifyInput,
  run: (args) => verified(args, { tool: "page_verify", submit: false }),
});

const submitPageTool = defineTool({
  name: "page_verify_submit",
  title: "Verify pages and submit their forms",
  description:
    "Runs page_verify with the pages' writes let through: a form whose empty submit showed validation is filled with sample values and submitted, and every other write the page tries reaches the backend, as the owner or as the member of `role`. It creates and changes real records, so call it only on a database the user agreed to write to. Takes the arguments of page_verify and answers the same report. Development only, and not available in MCP mode.",
  effect: "project",
  input: PageVerifyInput,
  run: (args) => verified(args, { tool: "page_verify_submit", submit: true }),
});

export const PAGE_VERIFY_TOOLS = [verifyPageTool, submitPageTool];
