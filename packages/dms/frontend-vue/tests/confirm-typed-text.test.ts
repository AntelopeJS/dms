// @vitest-environment jsdom
import { expect, it, vi } from "vitest";
import { defineComponent, h, ref } from "vue";
import { createConfirmModalHarness } from "./helpers/confirm-modal";
import { defined } from "./helpers/defined";

const Button = defineComponent({
  props: { label: String, disabled: Boolean },
  emits: ["click"],
  setup:
    (props, { emit }) =>
    () =>
      h(
        "button",
        { disabled: props.disabled, onClick: () => emit("click") },
        props.label,
      ),
});

const FormField = defineComponent({
  props: { error: String },
  setup:
    (props, { slots }) =>
    () =>
      h("div", [
        slots.default?.(),
        props.error ? h("p", { "data-error": "" }, props.error) : null,
      ]),
});

const Input = defineComponent({
  props: { modelValue: String },
  emits: ["update:modelValue"],
  setup(props, { emit, expose }) {
    const inputRef = ref<HTMLInputElement>();
    expose({
      get inputRef() {
        return inputRef.value;
      },
    });
    return () =>
      h("input", {
        ref: inputRef,
        value: props.modelValue,
        onInput: (event: Event) => {
          if (event.target instanceof HTMLInputElement)
            emit("update:modelValue", event.target.value);
        },
      });
  },
});

const harness = createConfirmModalHarness({
  components: { UButton: Button, UFormField: FormField, UInput: Input },
  globals: {
    useI18n: () => ({
      t: (
        key: string,
        params?: Parameters<
          import("../layers/dms-core/app/composables/translation/useTranslation").I18nTranslate
        >[1],
      ) => (params ? `${key} ${JSON.stringify(params)}` : key),
    }),
  },
});
const { mount, flush, closed } = harness;

const confirmButton = () =>
  defined(
    [...harness.host.querySelectorAll("button")].find(
      (button) => button.textContent === "Delete",
    ),
  );
const typedInput = () => defined(harness.host.querySelector("input"));
const typedError = () =>
  harness.host.querySelector("[data-error]")?.textContent;

async function type(value: string): Promise<void> {
  typedInput().value = value;
  typedInput().dispatchEvent(new Event("input"));
  await flush();
}

it("flags an empty or different typed text instead of disabling confirm", async () => {
  const onConfirm = vi.fn(async () => undefined);
  mount({
    title: "Delete?",
    description: "Gone for good",
    confirmLabel: "Delete",
    confirmText: "admin@example.com",
    onConfirm,
  });
  await flush();
  expect(confirmButton().disabled).toBe(false);
  expect(typedError()).toBeUndefined();

  confirmButton().click();
  await flush();
  expect(typedError()).toBe("dms.field_errors.required");
  expect(document.activeElement).toBe(typedInput());
  expect(onConfirm).not.toHaveBeenCalled();

  await type("admin@");
  expect(typedError()).toBeUndefined();
  confirmButton().click();
  await flush();
  expect(typedError()).toBe(
    'dms.confirm.type_mismatch {"text":"admin@example.com"}',
  );
  expect(onConfirm).not.toHaveBeenCalled();

  await type(" admin@example.com ");
  confirmButton().click();
  await flush();
  expect(onConfirm).toHaveBeenCalledOnce();
  expect(closed).toHaveBeenCalledWith(true);
});

it("matches the typed text ignoring case when asked", async () => {
  const onConfirm = vi.fn(async () => undefined);
  mount({
    title: "Delete?",
    confirmLabel: "Delete",
    confirmText: "Acme Corp",
    confirmTextCaseInsensitive: true,
    onConfirm,
  });
  await flush();

  await type("acme corp");
  confirmButton().click();
  await flush();
  expect(typedError()).toBeUndefined();
  expect(onConfirm).toHaveBeenCalledOnce();
});

it("keeps the case-sensitive match by default", async () => {
  const onConfirm = vi.fn(async () => undefined);
  mount({
    title: "Delete?",
    confirmLabel: "Delete",
    confirmText: "Acme Corp",
    onConfirm,
  });
  await flush();

  await type("acme corp");
  confirmButton().click();
  await flush();
  expect(typedError()).toBe('dms.confirm.type_mismatch {"text":"Acme Corp"}');
  expect(onConfirm).not.toHaveBeenCalled();
});

it.each([
  { name: "a second press runs the action once", press: "Delete", runs: 1 },
  { name: "a cancel keeps the action from running", press: "Keep", runs: 0 },
])("waits for an async body check: $name", async ({ press, runs }) => {
  let accept: (isValid: boolean) => void = () => undefined;
  const onConfirm = vi.fn(async () => undefined);
  mount({
    title: "Delete?",
    confirmLabel: "Delete",
    cancelLabel: "Keep",
    validate: () => new Promise<boolean>((resolve) => (accept = resolve)),
    onConfirm,
  });
  await flush();

  confirmButton().click();
  await flush();
  const acceptFirst = accept;
  defined(
    [...harness.host.querySelectorAll("button")].find(
      (button) => button.textContent === press,
    ),
  ).click();
  await flush();
  acceptFirst(true);
  accept(true);
  await flush();

  expect(onConfirm).toHaveBeenCalledTimes(runs);
});

it("runs the body check with the typed one and stays open when it fails", async () => {
  const validate = vi.fn(() => false);
  const onConfirm = vi.fn(async () => undefined);
  mount({
    title: "Delete?",
    description: "Gone for good",
    confirmLabel: "Delete",
    confirmText: "DELETE",
    validate,
    onConfirm,
  });
  await flush();

  confirmButton().click();
  await flush();
  expect(validate).toHaveBeenCalledOnce();

  expect(typedError()).toBe("dms.field_errors.required");
  expect(document.activeElement).not.toBe(typedInput());
  expect(onConfirm).not.toHaveBeenCalled();
  expect(closed).not.toHaveBeenCalled();

  validate.mockReturnValue(true);
  await type("DELETE");
  confirmButton().click();
  await flush();
  expect(onConfirm).toHaveBeenCalledOnce();
});
