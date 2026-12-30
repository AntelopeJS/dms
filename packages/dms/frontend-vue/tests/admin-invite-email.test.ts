import { describe, expect, it } from "vitest";
import AdminInvite from "../layers/dms-layout/app/emails/EmailAdminInvite.vue";
import { renderEmailTemplate } from "./helpers/email-render";

async function renderInvite(
  props: Partial<InstanceType<typeof AdminInvite>["$props"]>,
  locale = "en",
): Promise<string> {
  const html = await renderEmailTemplate(
    AdminInvite,
    {
      email: "invitee@local.test",
      signupLink: "https://app.local/auth/signup?token=t",
      expiresInDays: 7,
      ...props,
    },
    { locale },
  );
  return html.replace(/<!--[^>]*-->/g, "").replace(/&#39;/g, "'");
}

describe("EmailAdminInvite", () => {
  it("keeps today's generic wording without any name", async () => {
    const html = await renderInvite({});
    expect(html).toContain("You're Invited!");
    expect(html).toContain(
      "You've been invited to join our platform. Click the button below to create your account:",
    );
    expect(html).toContain("This invitation expires in 7 days.");
  });

  it("names the workspace, the platform and the inviter", async () => {
    const html = await renderInvite({
      workspaceName: "Storefront",
      platformName: "Acme",
      inviterName: "Ada",
    });
    expect(html).toContain("You're invited to Storefront");
    expect(html).toContain("Ada invited you to join Storefront on Acme.");
  });

  it("names the platform when the workspace is unknown", async () => {
    const html = await renderInvite({ platformName: "Acme" });
    expect(html).toContain("You've been invited to join Acme.");
  });

  it("writes the email in French", async () => {
    const html = await renderInvite(
      { workspaceName: "Storefront", platformName: "Acme" },
      "fr",
    );
    expect(html).toContain("Vous êtes invité à rejoindre Storefront");
    expect(html).toContain(
      "Vous avez été invité à rejoindre Storefront sur Acme.",
    );
    expect(html).toContain("Cette invitation expire dans 7 jours.");
  });
});
