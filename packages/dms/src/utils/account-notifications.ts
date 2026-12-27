import type { User } from "@antelopejs/interface-dms/auth/db";
import {
  AccountSubject,
  SecuritySubject,
} from "@antelopejs/interface-dms/notifications";
import {
  emitNotification,
  NOTIFICATION_LINKS,
  type NotificationDelivery,
  type NotificationTemplate,
} from "./notification-emitter";
import { backupCodeUsedTone, LOW_BACKUP_CODES } from "./notification-tones";
import { countryDisplayName } from "./sign-in-country";
import type { SignInDevice } from "./sign-in-devices";

function securityTemplate(
  messageId: string,
  icon: string,
  tone: NotificationTemplate["tone"],
): NotificationTemplate {
  return {
    icon,
    subject: SecuritySubject,
    messageId,
    linkTo: NOTIFICATION_LINKS.security,
    tone,
  };
}

const templates = {
  newLogin: securityTemplate("new_login", "i-ph-sign-in", "warning"),
  newLoginUnknownDevice: securityTemplate(
    "new_login_unknown_device",
    "i-ph-sign-in",
    "warning",
  ),
  passwordChanged: securityTemplate("password_changed", "i-ph-key", "warning"),
  loginMethodAdded: securityTemplate(
    "login_method_added",
    "i-ph-plugs-connected",
    "warning",
  ),
  loginMethodRemoved: securityTemplate(
    "login_method_removed",
    "i-ph-plugs",
    "warning",
  ),
  passwordReset: securityTemplate("password_reset", "i-ph-key", "warning"),
  emailChanged: securityTemplate(
    "email_changed",
    "i-ph-envelope-simple",
    "warning",
  ),
  backupCodesRegenerated: securityTemplate(
    "backup_codes_regenerated",
    "i-ph-arrows-clockwise",
    "neutral",
  ),
  backupCodeUsed: securityTemplate(
    "backup_code_used",
    "i-ph-lifebuoy",
    "warning",
  ),
  failedSignIns: securityTemplate(
    "failed_sign_ins",
    "i-ph-warning-octagon",
    "error",
  ),
  twoFactorLockout: securityTemplate(
    "two_factor_lockout",
    "i-ph-shield-warning",
    "error",
  ),
  welcome: {
    icon: "i-ph-hand-waving",
    subject: AccountSubject,
    messageId: "welcome",
    linkTo: NOTIFICATION_LINKS.security,
    tone: "success",
  },
} satisfies Record<string, NotificationTemplate>;

const TWO_FACTOR_METHODS: readonly string[] = ["totp", "email"];
const DEFAULT_TWO_FACTOR_METHOD = "totp";
const TWO_FACTOR_STATES = {
  enabled: { icon: "i-ph-shield-check", tone: "success" },
  disabled: { icon: "i-ph-shield-warning", tone: "warning" },
} as const;

function twoFactorTemplate(
  state: keyof typeof TWO_FACTOR_STATES,
  method: string,
): NotificationTemplate {
  const safeMethod = TWO_FACTOR_METHODS.includes(method)
    ? method
    : DEFAULT_TWO_FACTOR_METHOD;
  const { icon, tone } = TWO_FACTOR_STATES[state];
  return securityTemplate(`two_factor_${state}_${safeMethod}`, icon, tone);
}

/** The title naming the device, as precisely as the user agent allows. */
function newLoginTitle(device: SignInDevice): NotificationDelivery {
  if (device.browser && device.os) {
    return {
      titleKey: "title_browser_os",
      params: { browser: device.browser, os: device.os },
    };
  }
  return { params: { device: device.browser || device.os } };
}

/**
 * Warns an account of a sign-in from a device — or a country — it never signed
 * in from. Names the country, never the address: by its name in the account's
 * language of the moment, and by its code, which the dashboard names in the
 * language it reads the notification in.
 */
export function notifyNewLogin(
  user: Pick<User, "_id" | "language">,
  device: SignInDevice,
): Promise<void> {
  const isRecognised = Boolean(device.browser || device.os);
  const delivery = isRecognised ? newLoginTitle(device) : {};
  const params = { ...delivery.params };
  if (device.country) {
    params.country = countryDisplayName(device.country, user.language);
    params.countryCode = device.country;
  }
  return emitNotification(
    user._id,
    isRecognised ? templates.newLogin : templates.newLoginUnknownDevice,
    {
      ...delivery,
      params,
      descriptionKey: device.country ? "description" : "description_no_country",
    },
  );
}

export function notifyPasswordChanged(userId: string): Promise<void> {
  return emitNotification(userId, templates.passwordChanged);
}

/** @param email Address the reset code was sent to */
export function notifyPasswordReset(
  userId: string,
  email: string,
): Promise<void> {
  return emitNotification(userId, templates.passwordReset, {
    params: { email },
  });
}

export function notifyLoginMethodAdded(
  userId: string,
  providerName: string,
): Promise<void> {
  return emitNotification(userId, templates.loginMethodAdded, {
    params: { provider: providerName },
  });
}

export function notifyLoginMethodRemoved(
  userId: string,
  providerName: string,
): Promise<void> {
  return emitNotification(userId, templates.loginMethodRemoved, {
    params: { provider: providerName },
  });
}

export function notifyEmailChanged(
  userId: string,
  newEmail: string,
): Promise<void> {
  return emitNotification(userId, templates.emailChanged, {
    params: { email: newEmail },
  });
}

export function notifyTwoFactorEnabled(
  userId: string,
  method: string,
): Promise<void> {
  return emitNotification(userId, twoFactorTemplate("enabled", method));
}

export function notifyTwoFactorDisabled(
  userId: string,
  method: string,
): Promise<void> {
  return emitNotification(userId, twoFactorTemplate("disabled", method));
}

/** The description of a backup-codes notification for `count` codes held before. */
function countDescriptionKey(count: number): string {
  if (count === 0) return "description_none";
  if (count === 1) return "description_one";
  return "description";
}

/** @param previousCount Codes the user still held before the new set replaced them */
export function notifyBackupCodesRegenerated(
  userId: string,
  previousCount: number,
): Promise<void> {
  return emitNotification(userId, templates.backupCodesRegenerated, {
    params: { count: previousCount },
    descriptionKey: countDescriptionKey(previousCount),
  });
}

function backupCodeUsedWording(left: number): NotificationDelivery {
  if (left === 0) {
    return { titleKey: "title_none", descriptionKey: "description_none" };
  }
  return left <= LOW_BACKUP_CODES ? { descriptionKey: "description_low" } : {};
}

/** @param left Backup codes still unused after this sign-in */
export function notifyBackupCodeUsed(
  userId: string,
  left: number,
): Promise<void> {
  return emitNotification(
    userId,
    { ...templates.backupCodeUsed, tone: backupCodeUsedTone(left) },
    { ...backupCodeUsedWording(left), params: { left } },
  );
}

/** Details of a burst of wrong passwords. */
export interface FailedSignInsAlert {
  count: number;
  windowMinutes: number;
  /** Two-factor authentication still stands between the guesser and the account. */
  hasTwoFactor: boolean;
}

export function notifyFailedSignIns(
  userId: string,
  { count, windowMinutes, hasTwoFactor }: FailedSignInsAlert,
): Promise<void> {
  return emitNotification(userId, templates.failedSignIns, {
    params: { count, minutes: windowMinutes },
    descriptionKey: hasTwoFactor ? "description_two_factor" : "description",
  });
}

/** Details of a burst of two-factor codes that reached the account's limit. */
export interface TwoFactorLockoutAlert {
  count: number;
  windowMinutes: number;
}

/**
 * Warns that the account's wrong two-factor codes reached their limit, at
 * sign-in or on the Security page.
 *
 * @param burstId Identity of the burst, so it is reported once
 */
export function notifyTwoFactorLockout(
  userId: string,
  { count, windowMinutes }: TwoFactorLockoutAlert,
  burstId: string,
): Promise<void> {
  return emitNotification(userId, templates.twoFactorLockout, {
    params: { count, minutes: windowMinutes },
    idempotencyKey: `two-factor-lockout:${burstId}`,
  });
}

export function notifyWelcome(userId: string, name: string): Promise<void> {
  return emitNotification(
    userId,
    templates.welcome,
    name ? { params: { name } } : { titleKey: "title_anonymous" },
  );
}
