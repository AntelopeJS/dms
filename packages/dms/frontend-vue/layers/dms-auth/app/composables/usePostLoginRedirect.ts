import { isFunction } from "../../../dms-core/app/utils/type-check";
import type { User } from "#dms-core/app/types/user";
import { useEmailValidationRoute } from "../build/composables/useEmailValidationRoute";

type PostLoginDestination = string | (() => string | undefined);

interface PostLoginRedirectOptions {
  /**
   * Open the destination in place of the current page in the history. For a
   * page that consumed a one-time sign-in token (the OAuth completion, the
   * second factor): back on it, the user would only meet a dead token, or a
   * page sending them forward again.
   */
  replace?: boolean;
}

/**
 * Refresh authenticated state before resolving and opening the destination. A
 * user whose email waits for its validation goes through that page first.
 */
export async function usePostLoginRedirect(
  redirectUrl?: PostLoginDestination,
  options: PostLoginRedirectOptions = {},
) {
  const dmsApp = useDmsApp();
  const userSession = useDmsUserSession<User>();
  const { user } = userSession;
  const { addCurrentAccount } = useMultiAccount();
  const siteLayout = useSiteLayout();
  const homepage = useHomepage();
  const emailValidationRoute = useEmailValidationRoute();

  await userSession.fetch();
  if (!user.value) {
    throw new Error(
      "Unable to load the authenticated session. Please sign in again.",
    );
  }
  addCurrentAccount();

  await siteLayout.refresh();

  const i18n = dmsApp.$i18n;
  const language = user.value.language?.slice(0, 2);
  if (language && i18n.locales.value.some(({ code }) => code === language)) {
    await i18n.setLocale(language);
  }

  const destination =
    (isFunction(redirectUrl) ? redirectUrl() : redirectUrl) || homepage;
  await navigateDms(emailValidationRoute(destination) ?? destination, options);
}
