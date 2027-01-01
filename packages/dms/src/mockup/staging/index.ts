import {
  getRegisteredRoutes,
  UnregisterRoute,
} from "@antelopejs/interface-api";
import { Logging } from "@antelopejs/interface-core/logging";
import { defaultMockupsDir } from "../files";
import { registerFeedbackFetch } from "./feedback-fetch";
import { registerStagingPages } from "./pages";
import { LiveStudio } from "./live";
import { registerLiveRoutes, STUDIO_LIVE_API } from "./live-routes";
import { registerStagingRoutes, STUDIO_STAGING_API } from "./routes";
import { studioToken } from "./token";

export * from "./reader";
export { STUDIO_PERMISSION_ID, STUDIO_STAGING_API } from "./routes";
export type { StagingMockup, StagingSummary } from "./routes";
export { type FeedbackView, MAX_FEEDBACK_PER_MEMBER } from "./feedback";
export type { StagingFeedbackFetch } from "./feedback-fetch";
export { STUDIO_TOKEN_ENV } from "./token";
export { LiveStudio } from "./live";
export type { CursorPlace } from "./live-board";

let live: LiveStudio | undefined;

/**
 * Serves the Studio to read and comment, outside development: the pages and
 * the routes of the mockups `mockupsDir` holds, each at every version the
 * Studio drew in development. It warns in the log first, since the DMS
 * cannot tell a staging from production. With `DMS_STUDIO_TOKEN` set, the
 * development Studio that presents it fetches the comments.
 *
 * @throws When `DMS_STUDIO_TOKEN` is shorter than 32 characters
 */
export function startStagingStudio(mockupsDir = defaultMockupsDir()): void {
  if (live) return;
  const token = studioToken();
  live = new LiveStudio(mockupsDir);
  Logging.Warn(
    "[DMS] The Studio is on outside development (studio.staging): every member whose role holds See and comment the mockups reads the mockups deployed with this server and comments on them. The DMS cannot tell a staging from production: turn studio.staging off in production.",
  );
  registerStagingRoutes(mockupsDir);
  registerLiveRoutes(live, mockupsDir);
  if (token) registerFeedbackFetch(mockupsDir, token);
  registerStagingPages();
}

/** Takes the staging Studio's routes down, and ends the feed of every tab that follows a mockup live; its pages go with the module. */
export function endStagingStudio(): void {
  if (!live) return;
  live.close();
  live = undefined;
  for (const route of getRegisteredRoutes()) {
    const { location } = route;
    if (
      location.startsWith(STUDIO_STAGING_API) ||
      location.startsWith(STUDIO_LIVE_API)
    ) {
      UnregisterRoute(Number(route.id));
    }
  }
}
