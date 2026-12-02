import resolved from "virtual:dms-design/resolved";
import type { DmsDesignResolved } from "../../build/types/dms-design";

export * from "./email-logo";

export const emailFontFamily =
  '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';

/**
 * The inline styles of the DMS e-mails, every color read from the light
 * values of a design system (`virtual:dms-design/resolved`): e-mail clients
 * run no CSS variable and apply no dark scheme reliably. The call to action is
 * the primary solid button.
 */
export function emailStylesOf({ light: color }: DmsDesignResolved) {
  const action = {
    fill: color["--dms-accent-fill"],
    ink: color["--dms-accent-on-fill"],
  };
  return {
    main: {
      backgroundColor: color["--ui-bg-muted"],
      fontFamily: emailFontFamily,
    },
    container: {
      padding: "20px 0 48px",
    },
    card: {
      backgroundColor: color["--ui-bg"],
      borderRadius: "8px",
      padding: "40px",
      boxShadow: "0 1px 3px rgba(0, 0, 0, 0.1)",
    },
    logo: {
      marginBottom: "32px",
    },
    logoImage: {
      height: "60px",
      margin: "0 auto",
      display: "block",
    },
    heading: {
      color: color["--ui-text-highlighted"],
      fontSize: "24px",
      fontWeight: "600",
      margin: "0 0 24px",
      textAlign: "center" as const,
    },
    text: {
      color: color["--ui-text-toned"],
      fontSize: "15px",
      lineHeight: "1.6",
      margin: "0 0 16px",
    },
    otp: {
      box: {
        backgroundColor: color["--ui-bg-elevated"],
        borderRadius: "6px",
        margin: "24px 0",
        padding: "20px",
        textAlign: "center" as const,
      },
      label: {
        color: color["--ui-text-muted"],
        fontSize: "13px",
        margin: "0 0 8px",
        textAlign: "center" as const,
      },
      code: {
        color: color["--ui-text-highlighted"],
        fontSize: "32px",
        fontWeight: "700",
        letterSpacing: "6px",
        margin: "0",
        fontFamily: '"SF Mono", Monaco, "Courier New", monospace',
      },
    },
    buttonContainer: {
      margin: "24px 0",
      textAlign: "center" as const,
    },
    button: {
      backgroundColor: action.fill,
      borderRadius: "6px",
      color: action.ink,
      display: "inline-block",
      fontSize: "15px",
      fontWeight: "600",
      padding: "12px 24px",
      textDecoration: "none",
    },
    expires: {
      color: color["--ui-text-muted"],
      fontSize: "13px",
      margin: "0",
      textAlign: "center" as const,
    },
    divider: {
      borderTop: `1px solid ${color["--ui-border"]}`,
      margin: "32px 0",
    },
    footer: {
      color: color["--ui-text-dimmed"],
      fontSize: "12px",
      lineHeight: "1.5",
      margin: "0",
      textAlign: "center" as const,
    },
  };
}

/**
 * The inline styles of the DMS e-mails in the project's design system. A pure
 * call on the whole resolved module, so a client that imports only
 * `emailLogoUrl` from here bundles none of the resolved values.
 */
export const emailStyles = /* @__PURE__ */ emailStylesOf(resolved);
