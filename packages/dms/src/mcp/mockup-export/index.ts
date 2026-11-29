import { join } from "node:path";
import {
  EXPORT_PDF_FILE,
  listAnnotationsInSpec,
  type MockupName,
  mockupDirectory,
  parseSpec,
  readSpecText,
  writeAtomically,
} from "../../mockup";
import { captureAndPrint } from "./capture";
import { exportDocument, exportFooter } from "./document";
import {
  describeRefusal,
  type ExportOptions,
  planExport,
  planScreens,
} from "./plan";

export * from "./document";
export * from "./plan";

/** What an export asks: the mockup, where mockups live, the dashboard to draw it in, and the options. */
export interface ExportRequest {
  name: MockupName;
  mockupsDir: string;
  /** The dashboard origin, such as `http://localhost:3001`. */
  origin: string;
  options: ExportOptions;
}

/** What an export answers: the PDF written, or why there is none. */
export type ExportOutcome =
  | {
      ok: true;
      /** `mockups/<name>/export.pdf`, relative to the mockups' parent. */
      path: string;
      pdf: Buffer;
      /** Page ids in print order. */
      screens: string[];
      /** Page ids the viewer did not draw in time, printed without a picture. */
      undrawn: string[];
      schema: boolean;
    }
  | { ok: false; reason: "no_mockup" | "invalid"; message: string };

/**
 * Prints the mockup `name` to `mockups/<name>/export.pdf`: a cover with its
 * title, the date, its counts and contents grouped by module, one sheet per
 * screen drawn in the dashboard's `/mockup` viewer with its menu path, mode,
 * blocks and, when asked, its open annotations, then its data model when
 * asked and the spec has entities. Answers the PDF and where it was written.
 */
export async function exportMockupPdf(
  request: ExportRequest,
): Promise<ExportOutcome> {
  const { name, mockupsDir, options } = request;
  const text = await readSpecText(mockupsDir, name);
  if (text === undefined) {
    return {
      ok: false,
      reason: "no_mockup",
      message: `Mockup "${name}" does not exist: no mockups/${name}/spec.json.`,
    };
  }
  const read = parseSpec(text);
  if (!read.ok) {
    return {
      ok: false,
      reason: "invalid",
      message: `The spec of "${name}" does not parse: ${read.issues.map((issue) => `${issue.path || "/"} ${issue.message}`).join("; ")}`,
    };
  }
  const notes = (await listAnnotationsInSpec(name, mockupsDir)) ?? [];
  const planned = planExport(read.spec, notes, options, new Date());
  if (!planned.ok) {
    return {
      ok: false,
      reason: "invalid",
      message: describeRefusal(planned.refusal),
    };
  }
  const { plan } = planned;
  const printed = planScreens(plan);
  const screens = printed.map((screen) => screen.pageId);
  let drawn: ReadonlySet<string> = new Set();
  const pdf = await captureAndPrint(
    {
      name,
      pages: printed.map((screen) => ({
        id: screen.pageId,
        hasBlocks: screen.blocks.length > 0,
      })),
      ...(options.saasTenant !== undefined && {
        saasTenant: options.saasTenant,
      }),
      origin: request.origin,
    },
    (shots) => {
      drawn = new Set(shots.keys());
      return {
        html: exportDocument(plan, name, shots),
        pdf: {
          format: "A4",
          printBackground: true,
          displayHeaderFooter: true,
          headerTemplate: "<span></span>",
          footerTemplate: exportFooter(plan),
          preferCSSPageSize: true,
        },
      };
    },
  );
  await writeAtomically(
    join(mockupDirectory(mockupsDir, name), EXPORT_PDF_FILE),
    pdf,
  );
  return {
    ok: true,
    path: `mockups/${name}/${EXPORT_PDF_FILE}`,
    pdf,
    screens,
    undrawn: screens.filter((id) => !drawn.has(id)),
    schema: plan.schema !== undefined,
  };
}
