import { describe, expect, it } from "vitest";
import type { Component } from "vue";
import type { DmsBrandingLogo } from "../layers/dms-core/app/entries/shared/types/app-config";
import { isString } from "../layers/dms-core/app/utils/type-check";
import { defined } from "./helpers/defined";
import { renderEmailTemplate } from "./helpers/email-render";

interface EmailModule {
  default: Component;
}

const emailModules = import.meta.glob<EmailModule>(
  "../layers/dms-layout/app/emails/*.vue",
  { eager: true },
);

const PUBLIC_BASE = "https://admin.example.com";
const PUBLIC_PNG_LOGO = "/images/logo.png";
const SVG_LOGO = "/images/logo.svg";
const EMAIL_LOGOS: Partial<DmsBrandingLogo> = {
  default: { light: SVG_LOGO, dark: SVG_LOGO },
  email: { light: "/branding/email.png", dark: "/branding/email-dark.png" },
};

/** A path stands for `branding.logo.default.light`. */
function brandingLogo(logo: string | Partial<DmsBrandingLogo>) {
  return isString(logo) ? { default: { light: logo } } : logo;
}

function templateName(path: string): string {
  return path.split("/").pop()?.replace(".vue", "") ?? path;
}

const EMAIL_PROPS = {
  userName: "Ada",
  newEmail: "ada@new.test",
  expiresIn: "24 hours",
  expiresInHours: 24,
  partial: true,
  failedSources: ["media"],
};

function renderEmail(
  component: Component,
  logo: string | Partial<DmsBrandingLogo>,
  locale = "en",
): Promise<string> {
  return renderEmailTemplate(component, EMAIL_PROPS, {
    locale,
    appConfig: { branding: { logo: brandingLogo(logo) } },
    runtimeConfig: { public: { dms: { clientBaseUrl: PUBLIC_BASE } } },
  });
}

const templates = Object.entries(emailModules).map(
  ([path, module]) => [templateName(path), module.default] as const,
);

describe("built-in emails", () => {
  it.each(templates)(
    "%s leaves out a logo mail clients cannot load",
    async (_name, component) => {
      const html = await renderEmail(component, SVG_LOGO);
      expect(html).not.toContain("<img");
    },
  );

  it.each(templates)("%s draws a public PNG logo", async (_name, component) => {
    const html = await renderEmail(component, PUBLIC_PNG_LOGO);
    expect(html).toContain(`<img src="${PUBLIC_BASE}${PUBLIC_PNG_LOGO}"`);
  });

  it.each(templates)(
    "%s draws the email logo, with its dark variant",
    async (_name, component) => {
      const html = await renderEmail(component, EMAIL_LOGOS);
      expect(html).toContain(
        `<source media="(prefers-color-scheme: dark)" srcset="${PUBLIC_BASE}/branding/email-dark.png">`,
      );
      expect(html).toContain(`<img src="${PUBLIC_BASE}/branding/email.png"`);
    },
  );

  it.each(templates)("%s is written in French", async (_name, component) => {
    const html = await renderEmail(component, PUBLIC_PNG_LOGO, "fr");
    expect(html).toContain("Bonjour");
    expect(html).not.toMatch(/Hello|If you/);
  });

  it("words the code lifetime in the recipient's language", async () => {
    const [, component] = defined(
      templates.find(([name]) => name === "EmailResetPassword"),
    );
    expect(await renderEmail(component, PUBLIC_PNG_LOGO)).toContain(
      "This code expires in 24 hours.",
    );
    expect(await renderEmail(component, PUBLIC_PNG_LOGO, "fr")).toContain(
      "Ce code expire dans 24 heures.",
    );
  });

  it("marks a partial export in French", async () => {
    const [, component] = defined(
      templates.find(([name]) => name === "EmailExportReady"),
    );
    const html = await renderEmail(component, PUBLIC_PNG_LOGO, "fr");
    expect(html).toContain("<strong>incomplet</strong>");
    expect(html.replace(/<!--[^>]*-->/g, "")).toContain("— media.");
  });

  it("puts the two-factor disclaimer under the separator", async () => {
    const [, component] = defined(
      templates.find(([name]) => name === "EmailTwoFactor"),
    );
    const html = await renderEmail(component, PUBLIC_PNG_LOGO);
    const separator = html.indexOf("<hr>");
    expect(separator).toBeGreaterThan(-1);
    expect(html.indexOf("If you did not attempt to sign in")).toBeGreaterThan(
      separator,
    );
  });
});
