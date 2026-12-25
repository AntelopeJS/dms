import { SECURITY_ENDPOINT } from "./useSecurityOverview";

const EMAIL_CODE_URL = `${SECURITY_ENDPOINT}/two-factor/request-email-code`;

/** Emails the signed-in user a code, and says so in a toast. */
export function useEmailedCode() {
  const { t } = useI18n();
  const toast = useToast();
  const { presentError } = useApiErrorPresenter();
  const { $authFetch } = useAuthFetch();

  return async function sendEmailCode(): Promise<void> {
    try {
      await $authFetch(EMAIL_CODE_URL, { method: "POST" });
      toast.add({
        title: t("page.settings.two_factor.email_code_sent"),
        color: "success",
      });
    } catch (error) {
      presentError(error, {
        fallbackKey: "page.settings.two_factor.email_code_error",
      });
    }
  };
}
