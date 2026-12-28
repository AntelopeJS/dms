// @vitest-environment jsdom
import { expect, it } from "vitest";
import { defineComponent, h, inject } from "vue";
import { formInputsInjectionKey } from "@nuxt/ui/composables/useFormField";
import { useControlError } from "../layers/dms-ui/app/composables/form/useControlError";
import { host } from "./helpers/form-runtime";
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

/** An input that refuses all that is typed into it, as a list of pairs refuses a row without a name. */
const RefusingInput = defineComponent({
  setup() {
    const { report } = useControlError();
    return () => h("input", { onInput: () => report("Name this row") });
  },
});

/** An input whose parts take errors of their own, as an address does. */
const PartsInput = defineComponent({
  props: { id: { type: String, required: true } },
  setup(props) {
    const inputs = inject(formInputsInjectionKey);
    if (inputs) inputs.value[`${props.id}.street`] = { id: "street" };
    return () => h("input");
  },
});

async function saveRefusedSettings(channel: string) {
  const { saves } = await openForm(
    {
      kind: "create",
      fields: [
        textField("channel"),
        {
          ...textField("settings"),
          type: "key_value",
          defaultValue: { region: "eu" },
          component: { componentName: "Refusing" },
          disabledWhen: { field: "channel", in: ["locked"] },
        },
      ],
      schema: {
        type: "object",
        properties: {
          channel: { type: "string" },
          settings: {
            type: "object",
            additionalProperties: { type: "string" },
          },
        },
      },
    },
    () => ({ success: true }),
    undefined,
    new Map([["Refusing", RefusingInput]]),
  );
  await typeIn("settings", "x");
  await typeIn("channel", channel);
  await submitForm();
  return saves();
}

it("saves over what the input of a disabled field refuses (fails when an error nobody can fix blocks the save)", async () => {
  expect(await saveRefusedSettings("locked")).toHaveLength(1);
});

it("does not save over what the input of an enabled field refuses (fails when no input can refuse)", async () => {
  expect(await saveRefusedSettings("open")).toEqual([]);
});

it("takes the errors of a hidden field's parts out of the summary (fails when only the field's own error goes)", async () => {
  await openForm(
    {
      fields: [
        textField("channel"),
        {
          ...textField("address"),
          component: { componentName: "Parts" },
          visibleWhen: BY_EMAIL,
        },
      ],
      schema: {
        type: "object",
        properties: {
          channel: { type: "string" },
          address: {
            type: "object",
            properties: { street: { type: "string", minLength: 5 } },
          },
        },
      },
      fetchUrl: "/api/people/get?id=p1",
    },
    ({ method }) =>
      method === "GET"
        ? { channel: "email", address: { street: "Rue" } }
        : { success: true },
    undefined,
    new Map([["Parts", PartsInput]]),
  );
  await submitForm();
  const summary = () => host.querySelector("section")?.textContent ?? "";
  expect(summary()).toContain("address");
  await typeIn("channel", "sms");
  expect(summary()).not.toContain("address");
});
