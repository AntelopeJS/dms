export function useEmailValidationRoute() {
  const { user } = useDmsUserSession();
  const { mustValidateEmail } = useDmsRuntimeConfig().public.dms;

  return (destination: string) =>
    mustValidateEmail && user.value && !user.value.isValidated
      ? { path: "/auth/validate", query: { redirect: destination } }
      : undefined;
}
