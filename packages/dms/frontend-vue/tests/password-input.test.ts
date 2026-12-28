// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
  type App,
  computed,
  createApp,
  type FunctionalComponent,
  h,
  inject,
  nextTick,
  ref,
} from "vue";
import type PasswordInputComponent from "../layers/dms-ui/app/entries/components/form/PasswordInput";
import { defined } from "./helpers/defined";

interface InputStubProps {
  modelValue?: string;
  icon?: string;
  color?: string;
}

const Input: FunctionalComponent<InputStubProps> = (props, { attrs, slots }) =>
  h("div", [
    h("input", {
      ...attrs,
      value: props.modelValue,
      "data-icon": props.icon,
      "data-color": props.color,
    }),
    slots.trailing?.(),
  ]);
Input.props = ["modelValue", "icon", "color"];
Input.inheritAttrs = false;

interface ButtonStubProps {
  label?: string;
  icon?: string;
}

const Button: FunctionalComponent<ButtonStubProps> = (props, { attrs }) =>
  h(
    "button",
    { type: "button", ...attrs, "data-icon": props.icon },
    props.label,
  );
Button.props = ["label", "icon"];
Button.inheritAttrs = false;

const FormField: FunctionalComponent = (_props, { slots }) =>
  h("div", slots.default?.());

let app: App | undefined;
let host: HTMLDivElement;

type PasswordInputProps = Partial<
  InstanceType<typeof PasswordInputComponent>["$props"]
> &
  Pick<InputStubProps, "color">;

async function mount(props: PasswordInputProps = {}) {
  const { default: PasswordInput } =
    await import("../layers/dms-ui/app/entries/components/form/PasswordInput");
  const visible = ref(false);
  app = createApp({
    setup: () => () =>
      h(PasswordInput, {
        id: "secret",
        visible: visible.value,
        "onUpdate:visible": (value: boolean) => {
          visible.value = value;
        },
        ...props,
      }),
  });
  app.component("UInput", Input);
  app.component("UButton", Button);
  app.mount(host);
  await nextTick();
  return visible;
}

const input = () => defined(host.querySelector("input"));
const toggle = () => defined(host.querySelector("button"));

beforeEach(() => {
  vi.stubGlobal("useI18n", () => ({ t: (key: string) => key }));
  host = document.createElement("div");
  document.body.append(host);
});

afterEach(() => {
  app?.unmount();
  host.remove();
  vi.unstubAllGlobals();
});

it("hides the value until the eye shows it, and says which it does", async () => {
  const visible = await mount();
  expect(input().type).toBe("password");
  expect(toggle().getAttribute("aria-label")).toBe(
    "dms.form.input.show_password",
  );
  expect(toggle().getAttribute("aria-controls")).toBe("secret");
  expect(toggle().dataset.icon).toBe("i-ph-eye");

  toggle().click();
  await nextTick();

  expect(visible.value).toBe(true);
  expect(input().type).toBe("text");
  expect(toggle().getAttribute("aria-pressed")).toBe("true");
  expect(toggle().getAttribute("aria-label")).toBe(
    "dms.form.input.hide_password",
  );
  expect(toggle().dataset.icon).toBe("i-ph-eye-slash");
});

it("keeps a new password's toggle to its eye icon, shown or hidden (fails when a word widens it over the end of a long value)", async () => {
  const { default: NewPasswordField } =
    await import("../layers/dms-auth/app/entries/components/AuthNewPasswordField");
  app = createApp(NewPasswordField, { label: "New password" });
  app.component("UInput", Input);
  app.component("UButton", Button);
  app.component("UFormField", FormField);
  app.component("DmsPasswordRules", { render: () => null });
  app.mount(host);

  expect(input().dataset.icon).toBe("i-ph-lock-simple");
  expect(toggle().textContent).toBe("");
  toggle().click();
  await nextTick();
  expect(input().type).toBe("text");
  expect(toggle().textContent).toBe("");
});

it("names the confirmation of a password, which its field's label does not reach", async () => {
  vi.stubGlobal("ref", ref);
  vi.stubGlobal("computed", computed);
  vi.stubGlobal("inject", inject);
  vi.stubGlobal("useTranslation", () => ({
    processI18n: (text: string) => text,
  }));
  const { default: InputPassword } =
    await import("../layers/dms-ui/app/components/form/components/InputPassword.vue");
  const mountConfirmed = (confirmPlaceholder?: string) => {
    app = createApp(InputPassword, {
      id: "secret",
      confirmPassword: true,
      confirmPlaceholder,
    });
    app.config.globalProperties.$t = (key: string) => key;
    app.component("UInput", Input);
    app.component("UButton", Button);
    app.mount(host);
    return defined(host.querySelector("#secret-confirm"));
  };
  expect(mountConfirmed().getAttribute("aria-label")).toBe(
    "dms.form.input.confirm_password",
  );
  expect(input().getAttributeNames()).not.toContain("confirmpassword");
  app?.unmount();

  const named = mountConfirmed("Repeat the password");
  expect(named.getAttribute("placeholder")).toBe("Repeat the password");
  expect(named.getAttribute("aria-label")).toBeNull();
});

it("keeps the caller's colour unless the value is invalid", async () => {
  await mount({ color: "primary" });
  expect(input().dataset.color).toBe("primary");
  expect(input().getAttribute("aria-invalid")).toBeNull();
  app?.unmount();

  await mount({ color: "primary", invalid: true });
  expect(input().dataset.color).toBe("error");
  expect(input().getAttribute("aria-invalid")).toBe("true");
});
