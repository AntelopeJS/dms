import {
  getRegisteredRoutes,
  UnregisterRoute,
} from "@antelopejs/interface-api";
import { Logging } from "@antelopejs/interface-core/logging";
import { defaultMockupsDir } from "../files";
import { registerStagingPages } from "./pages";
import { registerStagingRoutes, STUDIO_STAGING_API } from "./routes";

export * from "./reader";
export { STUDIO_PERMISSION_ID, STUDIO_STAGING_API } from "./routes";
export type { StagingMockup, StagingSummary } from "./routes";
export { type FeedbackView, MAX_FEEDBACK_PER_MEMBER } from "./feedback";

let started = false;

/**
 * Serves the Studio to read and comment, outside development: the pages and
 * the routes of the mockups `mockupsDir` holds, each at every version the
 * Studio drew in development. It warns in the log first, since the DMS
 * cannot tell a staging from production.
 */
export function startStagingStudio(mockupsDir = defaultMockupsDir()): void {
  if (started) return;
  started = true;
  Logging.Warn(
    "[DMS] The Studio is on outside development (studio.staging): every member whose role holds See and comment the mockups reads the mockups deployed with this server and comments on them. The DMS cannot tell a staging from production: turn studio.staging off in production.",
  );
  registerStagingRoutes(mockupsDir);
  registerStagingPages();
}

/** Takes the staging Studio's routes down; its pages go with the module. */
export function endStagingStudio(): void {
  if (!started) return;
  started = false;
  for (const route of getRegisteredRoutes()) {
    if (route.location.startsWith(STUDIO_STAGING_API)) {
      UnregisterRoute(Number(route.id));
    }
  }
}
