import type { McpTool } from "../tool";
import { mockupAnnotationsTool } from "./mockup-annotations";
import { mockupApplyToPageTool } from "./mockup-apply-to-page";
import { mockupAskQuestionTool } from "./mockup-ask-question";
import { mockupBuildRunTool } from "./mockup-build-run";
import { mockupConvertToComponentTool } from "./mockup-convert-to-component";
import { mockupExportPdfTool } from "./mockup-export-pdf";
import { mockupFromPageTool } from "./mockup-from-page";
import { mockupInstallModulesTool } from "./mockup-install-modules";
import { mockupLinkComponentTool } from "./mockup-link-component";
import { mockupModuleCatalogTool } from "./mockup-module-catalog";
import { mockupPatchSpecTool } from "./mockup-patch-spec";
import { mockupProposeReplyTool } from "./mockup-propose-reply";
import { mockupQuestionAnsweredTool } from "./mockup-question-answered";
import { mockupQuestionsTool } from "./mockup-questions";
import { mockupReadSpecTool } from "./mockup-read-spec";
import { mockupReportBuildTool } from "./mockup-report-build";
import { mockupResolveAnnotationTool } from "./mockup-resolve-annotation";
import { mockupVerifyTool } from "./mockup-verify";
import { mockupWriteSpecTool } from "./mockup-write-spec";

/**
 * The tools that drive a dev-only mockup (`mockups/<name>/spec.json`, drawn on
 * `/studio`): read and resolve a reviewer's annotations, propose the reply to
 * a customer's comment, read, write or patch
 * the spec, make a custom section a reusable component (which writes
 * `design/components/<name>.json` too), link a Composition to the custom
 * component that builds it on the real page, convert a live page into one, build
 * it back into that page, read the build the user started and report its
 * pages, print it to a PDF and verify what the Studio draws of it. They read and write
 * `mockups/` under the working directory at each call. All but `mockup_install_modules` change the project
 * no further than the builder edits, so MCP mode serves them; installing
 * the modules a mockup lists changes the project's configuration and
 * dependencies, so it needs Full access and the user's approval.
 */
export const MOCKUP_TOOLS: readonly McpTool[] = [
  mockupAnnotationsTool,
  mockupResolveAnnotationTool,
  mockupProposeReplyTool,
  mockupQuestionsTool,
  mockupAskQuestionTool,
  mockupQuestionAnsweredTool,
  mockupReadSpecTool,
  mockupModuleCatalogTool,
  mockupInstallModulesTool,
  mockupWriteSpecTool,
  mockupPatchSpecTool,
  mockupConvertToComponentTool,
  mockupLinkComponentTool,
  mockupFromPageTool,
  mockupApplyToPageTool,
  mockupBuildRunTool,
  mockupReportBuildTool,
  mockupExportPdfTool,
  mockupVerifyTool,
];
