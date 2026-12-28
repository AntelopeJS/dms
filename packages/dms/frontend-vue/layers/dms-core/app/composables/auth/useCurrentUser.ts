/**
 * Global reactive access to the signed-in user's identity (name, email, ...).
 *
 * `user` is the shared session state from `useDmsUserSession`, so every consumer
 * (header menu, switch-account page, ...) re-renders as soon as it changes.
 * `refresh` has the frontend server read the user again into the session and
 * syncs the stored multi-account entry, so a profile edit propagates
 * immediately without re-logging in. It does not renew the session's tokens.
 */
export function useCurrentUser() {
  const { user, session } = useDmsUserSession<User>();
  const { syncActiveAccount } = useMultiAccount();

  async function refresh(): Promise<void> {
    const read = await $fetch<{
      user?: User;
      session?: typeof session.value;
    }>("/api/_auth/user", { method: "POST" });
    user.value = read.user ?? null;
    session.value = read.session ?? null;
    syncActiveAccount();
  }

  return {
    user,
    refresh,
  };
}
