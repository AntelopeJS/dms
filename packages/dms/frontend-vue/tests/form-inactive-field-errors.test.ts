// @vitest-environment jsdom
import { expect, it } from "vitest";
import { openForm, submitForm, textField, typeIn } from "./helpers/live-form";

const BY_EMAIL = { field: "channel", in: ["email"] };

async function saveInvalidEmail(channel: string) {
  const { saves } = await openForm(
    {
      kind: "create",
      fields: [
        { ...textField("channel"), defaultValue: "email" },
        { ...textField("email"), type: "email", visibleWhen: BY_EMAIL },
      ],
      schema: {
        type: "object",
        properties: {
          channel: { type: "string" },
          email: { type: "string", format: "email" },
        },
      },
    },
    () => ({ success: true }),
  );
  await typeIn("email", "not an address");
  await typeIn("channel", channel);
  await submitForm();
  return saves();
}

it("saves over a value its type refuses in a field a condition hides, and still sends it (fails when an error nobody can see blocks the save)", async () => {
  expect(await saveInvalidEmail("sms")).toEqual([
    { channel: "sms", email: "not an address" },
  ]);
});

it("does not save over a value its type refuses in a shown field (fails when no value is checked)", async () => {
  expect(await saveInvalidEmail("email")).toEqual([]);
});

it("saves when a hidden localized field lacks its fallback language (fails when an error nobody can see blocks the save)", async () => {
  const { saves } = await openForm(
    {
      fields: [
        textField("channel"),
        {
          ...textField("title"),
          localized: true,
          fallbackLocale: "en",
          visibleWhen: BY_EMAIL,
        },
      ],
      schema: {
        type: "object",
        properties: {
          channel: { type: "string" },
          title: { type: "object", additionalProperties: { type: "string" } },
        },
      },
      fetchUrl: "/api/people/get?id=p1",
    },
    ({ method }) =>
      method === "GET"
        ? { channel: "sms", title: { fr: "Bonjour" } }
        : { success: true },
  );
  await typeIn("channel", "post");
  await submitForm();
  expect(saves()).toEqual([{ channel: "post" }]);
});
