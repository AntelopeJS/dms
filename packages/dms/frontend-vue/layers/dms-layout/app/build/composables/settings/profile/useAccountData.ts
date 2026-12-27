import { isString } from "../../../../../../dms-core/app/utils/type-check";
import { pageRoutePath } from "#dms-core/app/utils/pageRoutes";
import UButton from "@nuxt/ui/components/Button.vue";
import UFormField from "@nuxt/ui/components/FormField.vue";
import UIcon from "@nuxt/ui/runtime/vue/components/Icon.vue";
import UInput from "@nuxt/ui/components/Input.vue";
import type { Ref } from "vue";
import { downloadFile } from "#dms-core/app/utils/downloadFile";
import { useConfirm } from "#dms-ui/app/composables/confirm";
import {
  type ConfirmImpact,
  ConfirmTextError,
} from "#dms-ui/app/composables/confirm/types";
import { INVALID_CODE_KEY, isCodeError } from "../security/codeRefusal";
import { useEmailedCode } from "../security/useEmailedCode";
import { resolveFieldErrors } from "#dms-core/app/composables/useFieldErrors";
import { REQUIRED_MESSAGE } from "#dms-core/app/composables/useFormValidation";

const PROFILE_ENDPOINT = pageRoutePath("/settings/user/profile");
const EXPORT_ENDPOINT = `${PROFILE_ENDPOINT}/account-export`;
const DELETION_ENDPOINT = `${PROFILE_ENDPOINT}/account-deletion`;
const EXPORT_FILE_PREFIX = "dms-account-export";
const JSON_INDENT = 2;
const ISO_DATE_LENGTH = 10;
const AUTH_ROUTE = "/auth";
const I18N = "page.settings.profile.data";
const INVALID_CURRENT_PASSWORD = "error.invalid_current_password";
const CONFIRMATION_REFUSED = `$${I18N}.delete_error_confirmation`;
const SECURITY_ERRORS = "page.settings.security.errors";

/** The proof control of the deletion dialog, as `UInput` exposes it. */
interface ProofInputHandle {
  inputRef?: HTMLInputElement;
}

/** Why the account cannot be deleted yet, as the API answers it. */
export interface DeletionBlocker {
  kind: "tenant" | "platform";
  tenantId?: string;
  tenantName?: string;
}

/** What deleting the account would remove, as the API answers it. */
export interface AccountDeletionImpact {
  email: string;
  hasPassword: boolean;
  /** Whether the code asked of an account without a password can be emailed. */
  canEmailCode: boolean;
  memberships: number;
  sessions: number;
  notifications: number;
  externalIdentities: number;
  invitesSent: number;
  blockers: DeletionBlocker[];
}

/** The export file name: `dms-account-export-2026-10-01.json`. */
export function accountExportFilename(at: Date = new Date()): string {
  return `${EXPORT_FILE_PREFIX}-${at.toISOString().slice(0, ISO_DATE_LENGTH)}.json`;
}

function useAccountDataContext() {
  const { $authFetch } = useAuthFetch();
  const { confirm } = useConfirm();
  const userSession = useDmsUserSession<User>();
  const { removeAccount } = useMultiAccount();
  const { processApiMessage } = useTranslation();
  const errorPresenter = useApiErrorPresenter();
  const toast = useToast();
  const { t } = useI18n();
  const sendEmailCode = useEmailedCode();

  const isExporting = ref(false);
  const isCheckingDeletion = ref(false);

  async function exportData(): Promise<void> {
    isExporting.value = true;
    try {
      const file = await $authFetch<unknown>(EXPORT_ENDPOINT);
      const blob = new Blob([JSON.stringify(file, null, JSON_INDENT)], {
        type: "application/json",
      });
      const url = URL.createObjectURL(blob);
      downloadFile(url, accountExportFilename());
      URL.revokeObjectURL(url);
      toast.add({
        color: "success",
        icon: "i-ph-check-circle",
        title: t(`${I18N}.export_done`),
      });
    } catch (error) {
      errorPresenter.presentError(error, {
        fallbackKey: `${I18N}.export_error`,
      });
    } finally {
      isExporting.value = false;
    }
  }

  async function signOutDeleted(): Promise<void> {
    const userId = userSession.user.value?._id;
    await userSession.clear().catch(() => undefined);
    if (userId) await removeAccount(userId).catch(() => undefined);
    toast.add({
      color: "success",
      icon: "i-ph-check-circle",
      title: t(`${I18N}.delete_done_title`),
      description: t(`${I18N}.delete_done_description`),
    });
    await navigateDms(AUTH_ROUTE);
  }

  return {
    $authFetch,
    confirm,
    processApiMessage,
    toast,
    t,
    isExporting,
    isCheckingDeletion,
    errorPresenter,
    exportData,
    signOutDeleted,
    sendEmailCode,
  };
}

/** The current password, or a code when the account has none. */
function proofField(
  { t, sendEmailCode }: ReturnType<typeof useAccountDataContext>,
  impact: AccountDeletionImpact,
  proof: Ref<string>,
  error: Ref<string | undefined>,
  input: Ref<ProofInputHandle | null>,
) {
  const look = impact.hasPassword
    ? {
        label: t(`${I18N}.delete_password`),
        type: "password",
        autocomplete: "current-password",
      }
    : {
        label: t(`${I18N}.delete_code`),
        description: t(`${I18N}.delete_code_help`),
        type: "text",
        autocomplete: "one-time-code",
      };
  const field = () =>
    h(
      UFormField,
      {
        label: look.label,
        description: look.description,
        error: error.value,
      },
      {
        default: () =>
          h(UInput<typeof proof.value, {}>, {
            ref: input,
            modelValue: proof.value,
            type: look.type,
            autocomplete: look.autocomplete,
            class: "w-full",
            "onUpdate:modelValue": (value) => {
              proof.value = isString(value) ? value : "";
              error.value = undefined;
            },
          }),
        error: ({ error: message }: { error?: string | boolean }) =>
          message
            ? [
                h(UIcon, {
                  name: "i-ph-warning-circle",
                  class: "size-3.5 shrink-0",
                }),
                String(message),
              ]
            : [],
      },
    );
  const sendButton = () =>
    h(UButton, {
      variant: "link",
      size: "sm",
      class: "w-fit px-0",
      label: t("page.settings.two_factor.send_code"),
      onClick: () => sendEmailCode(),
    });
  return () =>
    impact.canEmailCode && !impact.hasPassword
      ? h("div", { class: "grid gap-2" }, [field(), sendButton()])
      : field();
}

function createDeletionPresentation(
  context: ReturnType<typeof useAccountDataContext>,
) {
  const { t, confirm, processApiMessage } = context;

  function impactList(impact: AccountDeletionImpact): ConfirmImpact[] {
    return [
      {
        icon: "i-ph-users-three",
        label: t(`${I18N}.impact_memberships`),
        count: impact.memberships,
      },
      {
        icon: "i-ph-devices",
        label: t(`${I18N}.impact_sessions`),
        count: impact.sessions,
      },
      {
        icon: "i-ph-bell",
        label: t(`${I18N}.impact_notifications`),
        count: impact.notifications,
      },
      {
        icon: "i-ph-link",
        label: t(`${I18N}.impact_identities`),
        count: impact.externalIdentities,
      },
      {
        icon: "i-ph-envelope-simple",
        label: t(`${I18N}.impact_invites`),
        count: impact.invitesSent,
      },
    ];
  }

  function blockerNames(blockers: DeletionBlocker[]): string {
    return blockers
      .map((blocker) =>
        blocker.kind === "platform"
          ? t(`${I18N}.blocker_platform`)
          : (blocker.tenantName ?? blocker.tenantId ?? ""),
      )
      .join(", ");
  }

  async function explainBlockers(blockers: DeletionBlocker[]): Promise<void> {
    await confirm({
      title: t(`${I18N}.blocked_title`),
      description: t(`${I18N}.blocked_description`, {
        names: blockerNames(blockers),
      }),
      icon: "i-ph-crown-simple",
      color: "warning",
      blocked: true,
      cancelLabel: t(`${I18N}.blocked_close`),
    });
  }

  function proofCheck(
    proof: Ref<string>,
    error: Ref<string | undefined>,
    input: Ref<ProofInputHandle | null>,
  ) {
    return async (): Promise<boolean> => {
      if (proof.value.trim()) return true;
      error.value = processApiMessage(REQUIRED_MESSAGE);
      await nextTick();
      input.value?.inputRef?.focus();
      return false;
    };
  }

  return { impactList, explainBlockers, proofCheck };
}

/**
 * "Your data" on the profile page: download everything the DMS keeps about
 * the signed-in user, or delete the account after a proof of who asks and a
 * typed e-mail, then sign out.
 */
export function useAccountData() {
  const context = useAccountDataContext();
  const {
    $authFetch,
    confirm,
    errorPresenter,
    t,
    isCheckingDeletion,
    signOutDeleted,
  } = context;
  const { impactList, explainBlockers, proofCheck } =
    createDeletionPresentation(context);

  async function flagProof(
    error: Parameters<typeof resolveFieldErrors>[0],
    impact: AccountDeletionImpact,
    proofError: Ref<string | undefined>,
    proofInput: Ref<ProofInputHandle | null>,
  ): Promise<boolean> {
    const [refused] = resolveFieldErrors<"password">(error, {
      fields: impact.hasPassword ? ["password"] : [],
      codes: {
        [INVALID_CURRENT_PASSWORD]: {
          field: "password",
          message: `${SECURITY_ERRORS}.invalid_current_password`,
        },
      },
    }).fields;
    if (refused) {
      proofError.value = errorPresenter.resolveError(refused.message, {
        fallbackKey: refused.fallbackKey ?? "dms.field_errors.invalid",
        params: refused.params,
      })?.message;
    } else if (!impact.hasPassword && isCodeError(error)) {
      proofError.value = t(INVALID_CODE_KEY);
    } else {
      return false;
    }
    await nextTick();
    proofInput.value?.inputRef?.focus();
    return true;
  }

  async function submitDeletion(
    impact: AccountDeletionImpact,
    proof: string,
    proofError: Ref<string | undefined>,
    proofInput: Ref<ProofInputHandle | null>,
  ): Promise<boolean> {
    proofError.value = undefined;
    try {
      await $authFetch(DELETION_ENDPOINT, {
        method: "POST",
        body: {
          password: impact.hasPassword ? proof : undefined,
          code: impact.hasPassword ? undefined : proof.trim().toUpperCase(),
          confirmation: impact.email,
        },
      });
      return true;
    } catch (error) {
      if (await flagProof(error, impact, proofError, proofInput)) return false;
      const [refused] = resolveFieldErrors<"confirmation">(error, {
        fields: ["confirmation"],
        codes: { [CONFIRMATION_REFUSED]: "confirmation" },
      }).fields;
      if (refused)
        throw new ConfirmTextError(refused.message, { cause: error });
      errorPresenter.presentError(error, {
        fallbackKey: `${I18N}.delete_error`,
      });
      return false;
    }
  }

  async function confirmDeletion(impact: AccountDeletionImpact): Promise<void> {
    const proof = ref("");
    const proofError = ref<string>();
    const proofInput = ref<ProofInputHandle | null>(null);
    const confirmed = await confirm({
      title: t(`${I18N}.delete_confirm_title`),
      description: t(`${I18N}.delete_confirm_description`),
      icon: "i-ph-warning",
      color: "error",
      confirmIcon: "i-ph-trash",
      confirmLabel: t(`${I18N}.delete_confirm_button`),
      impact: impactList(impact),
      body: proofField(context, impact, proof, proofError, proofInput),
      confirmText: impact.email,
      validate: proofCheck(proof, proofError, proofInput),
      onConfirm: () =>
        submitDeletion(impact, proof.value, proofError, proofInput),
    });
    if (confirmed) await signOutDeleted();
  }

  async function deleteAccount(): Promise<void> {
    isCheckingDeletion.value = true;
    let impact: AccountDeletionImpact;
    try {
      impact = await $authFetch<AccountDeletionImpact>(DELETION_ENDPOINT);
    } catch (error) {
      errorPresenter.presentError(error, {
        fallbackKey: `${I18N}.delete_error`,
      });
      return;
    } finally {
      isCheckingDeletion.value = false;
    }
    if (impact.blockers.length > 0) return explainBlockers(impact.blockers);
    return confirmDeletion(impact);
  }

  return {
    isExporting: context.isExporting,
    isCheckingDeletion,
    exportData: context.exportData,
    deleteAccount,
  };
}
