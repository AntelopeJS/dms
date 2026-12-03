import { isPreviewPath } from "#dms-core/app/entries/utils/previewFrame";

const ONBOARDING_PATH = "/onboarding";
const LOGIN_PATH = "/auth";

function completedOnboardingDestination(): string {
  const { loggedIn } = useDmsUserSession();
  return loggedIn.value ? useHomepage() : LOGIN_PATH;
}

export default defineDmsMiddleware(async (to) => {
  if (isPreviewPath(to.path)) return;
  const isOnboardingRoute = to.path.startsWith(ONBOARDING_PATH);

  let info;
  try {
    info = await useOnboarding();
  } catch {
    return;
  }

  if (isOnboardingRoute) {
    if (!info.hasOnboarded) return;
    return navigateDms(completedOnboardingDestination(), { replace: true });
  }

  if (info.hasOnboarded) return;

  return navigateDms(ONBOARDING_PATH);
});
