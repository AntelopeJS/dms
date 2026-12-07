import { HTTPResult } from "@antelopejs/interface-api";
import type { User } from "@antelopejs/interface-dms/auth/db";
import type {
  BannerButtonAction,
  BannerContent,
} from "@antelopejs/interface-dms/base";
import { Banner } from "@antelopejs/interface-dms/base/banner";
import { serializeConfirmDialog } from "@antelopejs/interface-dms/base/confirm-dialog";
import { DefaultDataTypes } from "@antelopejs/interface-dms/base/data-types/default-types";
import { ButtonVariant } from "@antelopejs/interface-dms/base/types/button";
import { pageRoutePath } from "@antelopejs/interface-dms/page";
import { z } from "zod";
import { aiConfig } from "../../config";
import {
  AiCredentialRefusal,
  finishCodexSignIn,
  linkClaude,
  memberAiSubscription,
  startCodexSignIn,
  unlinkMemberAi,
} from "../../implementations/dms/services";

const TEXTS = "$page.settings.ai_agents.subscription";
const ICON = "i-ph-key";
const HTTP_BAD_REQUEST = 400;
const HTTP_NOT_FOUND = 404;
/** The route the Subscription tab's banner and its actions call, under the page's own routes. */
export const SUBSCRIPTION_ROUTE = "/subscription";

/** What the Link Claude dialog posts. */
export const ClaudeLinkSchema = z.strictObject({
  kind: z.enum(["oauth-token", "api-key"]),
  secret: z.string().trim().min(1),
});
type ClaudeLink = z.infer<typeof ClaudeLinkSchema>;

/** What the Paste the ChatGPT address dialog posts. */
export const CodexCallbackSchema = z.strictObject({
  url: z.string().trim().min(1),
});
type CodexCallback = z.infer<typeof CodexCallbackSchema>;

/**
 * The Subscription tab's banner: whether the member linked their own Claude
 * or Codex, with the buttons that link, replace or unlink it. `pagePath` is
 * the page whose routes answer it.
 */
export function subscriptionBanner(pagePath: string) {
  return Banner({
    fetchUrl: pageRoutePath(pagePath, SUBSCRIPTION_ROUTE),
  }).meta({ name: `${TEXTS}.name`, icon: ICON });
}

/**
 * Refuses a Subscription route while the assistant runs on the server's
 * subscription: no member links one then.
 *
 * @throws HTTPResult(404) unless the subscription is `member`
 */
function assertMemberSubscription(): void {
  if (aiConfig().subscription !== "member") {
    throw new HTTPResult(HTTP_NOT_FOUND, { message: `${TEXTS}.error.off` });
  }
}

function routeOf(pagePath: string, suffix: string): string {
  return pageRoutePath(pagePath, `${SUBSCRIPTION_ROUTE}${suffix}`);
}

function claudeAction(pagePath: string): BannerButtonAction {
  return {
    label: `${TEXTS}.claude.action`,
    icon: "i-ph-sparkle",
    variant: ButtonVariant.solid,
    confirm: serializeConfirmDialog({
      title: `${TEXTS}.claude.title`,
      description: `${TEXTS}.claude.description`,
      icon: "i-ph-sparkle",
      confirmLabel: `${TEXTS}.claude.confirm`,
      fields: [
        {
          id: "kind",
          label: `${TEXTS}.claude.kind`,
          type: new DefaultDataTypes.SelectType({
            items: [
              { value: "oauth-token", label: `${TEXTS}.claude.oauth_token` },
              { value: "api-key", label: `${TEXTS}.claude.api_key` },
            ],
          }),
          required: true,
        },
        {
          id: "secret",
          label: `${TEXTS}.claude.secret`,
          type: new DefaultDataTypes.SecretType({
            revealable: false,
            copyable: false,
          }),
          required: true,
        },
      ],
    }),
    target: {
      type: "api",
      url: routeOf(pagePath, "/claude"),
      method: "POST",
      successMessage: `${TEXTS}.linked_toast`,
    },
  };
}

function codexActions(
  pagePath: string,
  signInUrl: string,
): BannerButtonAction[] {
  return [
    {
      label: `${TEXTS}.codex.action`,
      icon: "i-ph-open-ai-logo",
      color: "neutral",
      variant: ButtonVariant.outline,
      target: { type: "external", url: signInUrl, newTab: true },
    },
    {
      label: `${TEXTS}.codex.paste.action`,
      icon: "i-ph-clipboard-text",
      color: "neutral",
      variant: ButtonVariant.outline,
      confirm: serializeConfirmDialog({
        title: `${TEXTS}.codex.paste.title`,
        description: `${TEXTS}.codex.paste.description`,
        icon: "i-ph-clipboard-text",
        confirmLabel: `${TEXTS}.codex.paste.confirm`,
        fields: [
          {
            id: "url",
            label: `${TEXTS}.codex.paste.field`,
            type: new DefaultDataTypes.StringType({
              placeholder: "http://localhost:1455/auth/callback?code=…",
            }),
            required: true,
          },
        ],
      }),
      target: {
        type: "api",
        url: routeOf(pagePath, "/codex"),
        method: "POST",
        successMessage: `${TEXTS}.linked_toast`,
      },
    },
  ];
}

function unlinkAction(pagePath: string): BannerButtonAction {
  return {
    label: `${TEXTS}.unlink.action`,
    icon: "i-ph-link-break",
    color: "neutral",
    confirm: {
      title: `${TEXTS}.unlink.title`,
      description: `${TEXTS}.unlink.description`,
      confirmLabel: `${TEXTS}.unlink.action`,
      color: "error",
    },
    target: {
      type: "api",
      url: routeOf(pagePath, "/unlink"),
      method: "POST",
      successMessage: `${TEXTS}.unlinked_toast`,
    },
  };
}

/**
 * What the Subscription tab tells `user`: their linked subscription and how
 * to unlink it, or how to link one. Nothing falls back to the server's
 * subscription: a member without one is asked to link theirs.
 */
export async function subscriptionContent(
  pagePath: string,
  user: User,
): Promise<BannerContent> {
  assertMemberSubscription();
  const userId = String(user._id);
  const linked = await memberAiSubscription(userId);
  if (linked !== undefined) {
    return {
      tone: "success",
      icon: ICON,
      title: `${TEXTS}.linked.${linked.kind}`,
      description: {
        key: `${TEXTS}.linked.description`,
        params: {
          date: {
            type: "date",
            value: linked.linkedAt.toISOString(),
            format: "day",
          },
        },
      },
      actions: [unlinkAction(pagePath)],
    };
  }
  const { url } = await startCodexSignIn(userId);
  return {
    tone: "info",
    icon: ICON,
    title: `${TEXTS}.unlinked.title`,
    description: `${TEXTS}.unlinked.description`,
    actions: [claudeAction(pagePath), ...codexActions(pagePath, url)],
  };
}

/** Links the member's Claude: a `claude setup-token` token or an Anthropic API key. */
export async function saveClaude(
  user: User,
  { kind, secret }: ClaudeLink,
): Promise<{ linked: true } | HTTPResult> {
  assertMemberSubscription();
  try {
    await linkClaude(String(user._id), kind, secret);
    return { linked: true };
  } catch (error) {
    if (!(error instanceof AiCredentialRefusal)) throw error;
    return new HTTPResult(HTTP_BAD_REQUEST, {
      message: `${TEXTS}.error.claude`,
    });
  }
}

/** Finishes the member's ChatGPT sign-in from the address their browser landed on. */
export async function saveCodex(
  user: User,
  { url }: CodexCallback,
): Promise<{ linked: true } | HTTPResult> {
  assertMemberSubscription();
  try {
    await finishCodexSignIn(String(user._id), url);
    return { linked: true };
  } catch (error) {
    if (!(error instanceof AiCredentialRefusal)) throw error;
    return new HTTPResult(HTTP_BAD_REQUEST, {
      message: `${TEXTS}.error.codex`,
    });
  }
}

/** Unlinks the member's subscription. */
export async function unlink(user: User): Promise<{ unlinked: boolean }> {
  assertMemberSubscription();
  return { unlinked: await unlinkMemberAi(String(user._id)) };
}
