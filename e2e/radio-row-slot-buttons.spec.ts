import { expect, test } from "@antelopejs/dms/e2e";

const SHOWCASE = "/foundations/foundations-surfaces";

test("a DmsRadioRow is picked through its radio role and its text, while a button in its media or leading slot fires alone", async ({
  adminPage,
}) => {
  await adminPage.goto(SHOWCASE);
  const group = adminPage.getByRole("radiogroup", { name: "Row layout" });
  const comfortable = group.getByRole("radio").nth(0);
  const compact = group.getByRole("radio").nth(1);
  const clicked = adminPage.getByText(/Clicked:/);
  await expect(comfortable).toBeChecked();

  await compact.check();
  await expect(compact).toBeChecked();
  await expect(comfortable).not.toBeChecked();

  await group.getByRole("button", { name: "Preview Comfortable" }).click();
  await group.getByRole("button", { name: "About Comfortable" }).click();
  await expect(clicked).toHaveText(
    "Clicked: Preview Comfortable, About Comfortable",
  );
  await expect(compact).toBeChecked();
  await expect(comfortable).not.toBeChecked();

  const text = await group
    .getByText("Roomy rows with a preview.")
    .boundingBox();
  if (!text) throw new Error("the row's description is not laid out");
  await adminPage.mouse.click(
    text.x + text.width / 2,
    text.y + text.height / 2,
  );
  await expect(comfortable).toBeChecked();
  await expect(compact).not.toBeChecked();
});

test("a non-native control in a DmsRadioRow's media or leading slot fires on a click or Enter and leaves the selection alone", async ({
  adminPage,
}) => {
  await adminPage.goto(SHOWCASE);
  const group = adminPage.getByRole("radiogroup", {
    name: "Custom controls",
  });
  const comfortable = group.getByRole("radio").nth(0);
  const compact = group.getByRole("radio").nth(1);
  const clicked = adminPage.getByText(/Custom clicked:/);
  await expect(comfortable).toBeChecked();

  await group.getByRole("button", { name: "Media action Compact" }).click();
  await group.getByRole("button", { name: "Leading action Compact" }).click();
  await expect(clicked).toHaveText(
    "Custom clicked: Media Compact, Leading Compact",
  );
  await expect(comfortable).toBeChecked();
  await expect(compact).not.toBeChecked();

  await group.getByRole("button", { name: "Media action Compact" }).focus();
  await adminPage.keyboard.press("Enter");
  await group.getByRole("button", { name: "Leading action Compact" }).focus();
  await adminPage.keyboard.press("Enter");
  await expect(clicked).toHaveText(
    "Custom clicked: Media Compact, Leading Compact, Media Compact, Leading Compact",
  );
  await expect(comfortable).toBeChecked();
  await expect(compact).not.toBeChecked();

  await compact.check();
  await expect(compact).toBeChecked();
  await expect(comfortable).not.toBeChecked();
});
