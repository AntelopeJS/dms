import { isPreviewPath } from "#dms-core/app/entries/utils/previewFrame";

/**
 * Asks for the onboarding status as the app starts rather than when the
 * `onboarding` middleware does, once the plugins and the page have set up:
 * the request runs alongside the others the render makes, and the middleware
 * joins it. A failure stays the middleware's to handle. A `/dms-preview`
 * frame, which the middleware lets through, asks nothing.
 */
export default defineDmsPlugin(() => {
  if (isPreviewPath(useDmsRoute().path)) return;
  useOnboarding().catch(() => undefined);
});
