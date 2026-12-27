import { matchesRoutePrefix } from "../../../dms-core/app/utils/routePath";
import { isObject } from "../../../dms-core/app/utils/type-check";
import { useEmailValidationRoute } from "../build/composables/useEmailValidationRoute";

interface AuthMiddlewareOptions {
  navigateAuthenticatedTo?: string;
  navigateUnauthenticatedTo?: string;
}

type MiddlewareMeta = boolean | AuthMiddlewareOptions;

function isAuthOptions(value: MiddlewareMeta): value is AuthMiddlewareOptions {
  return isObject(value) && value !== null;
}

/**
 * Loads the signed-in user's permission set before the page draws. A failed
 * load does not stop the navigation: the page draws without the set, so
 * every permission check answers no, and the failure is shown to the user.
 * The engine's app context ends at the middleware's first await, so its
 * caller captures both composables before then.
 */
async function loadPermissionsIfNeeded(
  { loadPermissions }: ReturnType<typeof usePermissions>,
  errorPresenter: ReturnType<typeof useApiErrorPresenter>,
) {
  try {
    await loadPermissions();
  } catch (error: unknown) {
    errorPresenter.presentError(error, {
      fallbackKey: "error.500.description",
    });
  }
}

function handleAuthenticatedUser(options: MiddlewareMeta) {
  if (isAuthOptions(options) && options.navigateAuthenticatedTo) {
    return navigateDms(options.navigateAuthenticatedTo);
  }
}

function handleUnauthenticatedUser(
  to: ReturnType<typeof useDmsRoute>,
  options: MiddlewareMeta,
) {
  if (isAuthOptions(options) && options.navigateUnauthenticatedTo) {
    return navigateDms(options.navigateUnauthenticatedTo);
  }

  if (matchesRoutePrefix(to.path, "/auth")) return;

  return navigateDms({
    path: "/auth",
    query: { redirect: to.fullPath },
  });
}

async function isPublicAccessRoute(to: ReturnType<typeof useDmsRoute>) {
  const siteLayout = useSiteLayout();

  if (!siteLayout.siteLayout.value) {
    await siteLayout.loadSiteLayout();
  }

  const routeMatch = siteLayout.findMatchingRoute(to.path);
  return routeMatch?.metadata?.publicAccess === true;
}

export default defineDmsMiddleware(async (to) => {
  if (to.matched.length === 0) return;

  const validation = useEmailValidationRoute()(to.fullPath);
  if (useDmsError().value && !validation) return abortDmsNavigation();

  const options = to.meta.auth;
  if (!options) return;

  const { loggedIn } = useDmsUserSession();
  const permissions = usePermissions();
  const errorPresenter = useApiErrorPresenter();

  if (await isPublicAccessRoute(to)) return;

  if (validation) {
    return to.path === validation.path ? undefined : navigateDms(validation);
  }

  if (loggedIn.value) {
    await loadPermissionsIfNeeded(permissions, errorPresenter);
    return handleAuthenticatedUser(options);
  }

  return handleUnauthenticatedUser(to, options);
});
