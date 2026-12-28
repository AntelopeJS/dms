import { expect, test } from "@antelopejs/dms/e2e";

const MY_AI_AGENTS = "/settings/user/ai-agents";

test("a member opens My AI agents and finds the agents they connected, the actions waiting for them and what their agents did, each on its own tab", async ({
  adminPage,
}) => {
  await adminPage.goto(MY_AI_AGENTS);
  const tab = (name: string) => adminPage.getByRole("tab", { name });

  await expect(tab("Connections")).toBeVisible();
  await expect(adminPage.getByText("No connected agent")).toBeVisible();

  await tab("Approvals").click();
  await expect(adminPage).toHaveURL(/tab=approvals/);
  await expect(
    adminPage.getByText("No agent action waits for you"),
  ).toBeVisible();

  await tab("History").click();
  await expect(
    adminPage.getByText("Your agents did nothing here yet"),
  ).toBeVisible();
});

test("the workspace settings keep the fields hidden from AI, beside the link to My AI agents", async ({
  adminPage,
}) => {
  await adminPage.goto("/settings/workspace/ai-exclusions");

  await expect(
    adminPage.getByRole("button", { name: "Hide fields" }),
  ).toBeVisible();
  await expect(
    adminPage.getByRole("link", { name: "My AI agents", exact: true }),
  ).toBeVisible();
});
