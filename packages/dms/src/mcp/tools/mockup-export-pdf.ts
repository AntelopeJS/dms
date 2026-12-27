import { defaultMockupsDir, EXPORT_PDF_FILE } from "../../mockup";
import { exportOptionsSchema } from "../mockup-export/plan";
import { defineTool, jsonResult, textResult } from "../tool";
import { mockupArgument, withMockup } from "./mockup-support";
import { dashboardOrigin } from "./page-verify";

/** `mockup_export_pdf`: prints a mockup to `mockups/<name>/export.pdf`. */
export const mockupExportPdfTool = defineTool({
  name: "mockup_export_pdf",
  title: "Export a mockup to PDF",
  description:
    "Prints a mockup to one PDF at mockups/<name>/export.pdf: a cover with its title, the date, its counts and a contents list grouped by module; one sheet per screen, drawn in the dashboard's /studio viewer by page_verify's headless Chromium (the real sidebar and header, on the spec's fixtures), with its menu path, its mode and its block list, and its open annotations when annotations is true; then the data model, an ERD and an entity table, when includeSchema is true and the spec has entities. Screens print grouped like the contents: the app's own pages, then each module in the spec's order, each page followed by its sub-pages. pages keeps only those page ids. A mockup whose installed module provides tenancy (saas) prints in SaaS mode, as saasTenant names a tenant of fixtures.tenants, the first one when it is absent; saasTenant needs such a module to be installed in the project, and without one every page prints single-tenant and saasTenant is refused. A module's group is titled as the module registers its title, or by its id when that title is an i18n key. Refused while another export of the mockup runs, from this tool or the viewer's Export PDF button. Answers { path, screens, undrawn, schema }: undrawn lists the pages printed without a picture: the viewer did not draw them in time or, with ai.analyst \"structure\", they draw a registered page's real blocks, which can show row values. The first call installs Chromium, as page_verify's does. Development only.",
  effect: "builder",
  input: exportOptionsSchema.extend({ name: mockupArgument }),
  run: ({ name: raw, ...options }) =>
    withMockup(raw, async (name) => {
      const { startExport } = await import("../mockup-export");
      const started = await startExport({
        name,
        mockupsDir: defaultMockupsDir(),
        origin: dashboardOrigin(),
        options,
      });
      if (!started.ok) return textResult(started.message, true);
      const outcome = await started.finished;
      if (outcome.status === "failed") return textResult(outcome.message, true);
      return jsonResult({
        path: `mockups/${name}/${EXPORT_PDF_FILE}`,
        screens: outcome.screens,
        undrawn: outcome.undrawn,
        schema: outcome.schema,
      });
    }),
});
