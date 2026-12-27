import { pageRoutePath } from "#dms-core/app/utils/pageRoutes";
const PREFERENCES_ENDPOINT = pageRoutePath(
  "/settings/user/region",
  "/preferences",
);

/**
 * Switches the interface language and stores it in the user's preferences, then
 * reads the session again: the interface follows the session's language, so
 * it would otherwise revert to the previously stored one. Every language
 * switcher goes through it.
 *
 * A failed write or session read stays silent: the interface has
 * already switched.
 */
export function useUserLanguage() {
  const dmsApp = useDmsApp();
  const { $authFetch } = useAuthFetch();
  const userSession = useDmsUserSession();

  async function changeLanguage(language: string): Promise<void> {
    await dmsApp.$i18n.setLocale(language);

    // prettier-ignore
    try {
      await $authFetch(PREFERENCES_ENDPOINT, {
        method: "POST",
        body: { language },
      });

      await userSession.fetch();
    } catch {}
  }

  return { changeLanguage };
}
