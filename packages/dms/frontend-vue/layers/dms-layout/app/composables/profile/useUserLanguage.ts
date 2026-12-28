const LANGUAGE_ENDPOINT = "/api/_auth/language";

/**
 * Switches the interface language and stores it in the user's preferences and
 * in the session, in one request: the interface follows the session's
 * language, so it would otherwise revert to the previously stored one. Every
 * language switcher goes through it.
 *
 * A failed write stays silent: the interface has already switched.
 */
export function useUserLanguage() {
  const dmsApp = useDmsApp();
  const { $authFetch } = useAuthFetch();
  const { user, session } = useDmsUserSession();

  async function changeLanguage(language: string): Promise<void> {
    await dmsApp.$i18n.setLocale(language);

    // prettier-ignore
    try {
      const stored = await $authFetch<{
        user?: typeof user.value;
        session?: typeof session.value;
      }>(LANGUAGE_ENDPOINT, { method: "POST", body: { language } });
      user.value = stored.user ?? null;
      session.value = stored.session ?? null;
    } catch {}
  }

  return { changeLanguage };
}
