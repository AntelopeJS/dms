// @vitest-environment jsdom
import { afterEach, expect, it } from "vitest";
import { type App, type VNodeChild, createApp, h, nextTick, ref } from "vue";
import Button from "@nuxt/ui/components/Button.vue";
import Input from "@nuxt/ui/components/Input.vue";
import FieldRow from "../layers/dms-ui/app/components/field-row/FieldRow.vue";
import RichText from "../layers/dms-ui/app/components/form/components/RichText.vue";
import { host, t } from "./helpers/form-runtime";
import { defined } from "./helpers/defined";

let app: App | undefined;

afterEach(() => {
  app?.unmount();
  app = undefined;
  isDisabled.value = false;
});

const isDisabled = ref(false);

async function mountEditor(
  wrap: (editor: VNodeChild) => VNodeChild = (editor) => editor,
) {
  const value = ref("<p>Hello</p>");
  app = createApp({
    render: () =>
      wrap(
        h(RichText, {
          id: "bio",
          disabled: isDisabled.value,
          modelValue: value.value,
          "onUpdate:modelValue": (next: string) => (value.value = next),
        }),
      ),
  });
  app.component("UInput", Input);
  app.component("UButton", Button);
  app.component("USkeleton", { render: () => h("i") });
  app.component("DmsClientOnly", (_, { slots }) => slots.default?.());
  app.mount(host);
  await nextTick();
  await nextTick();
  return value;
}

const editable = () =>
  defined(host.querySelector<HTMLElement>('[contenteditable="true"]'));

function press(target: HTMLElement, key: string, ctrlKey = false) {
  const event = new KeyboardEvent("keydown", {
    key,
    ctrlKey,
    bubbles: true,
    cancelable: true,
  });
  target.dispatchEvent(event);
  return event;
}

it("inserts the link on Enter without submitting the form around it", async () => {
  const value = await mountEditor();
  press(editable(), "a", true);
  defined(
    host.querySelector<HTMLButtonElement>(
      `button[title="${t("dms.form.richtext.toolbar.link")}"]`,
    ),
  ).click();
  await nextTick();
  const url = defined(host.querySelector("input"));
  url.value = "https://example.com";
  url.dispatchEvent(new Event("input"));
  await nextTick();

  const enter = press(url, "Enter");
  await nextTick();
  expect(value.value).toContain('href="https://example.com"');
  expect(enter.defaultPrevented).toBe(true);
});

it("is named by the label of its row, which names native controls alone", async () => {
  await mountEditor((editor) =>
    h(FieldRow, { label: "Biography", labelFor: "bio" }, () => editor),
  );
  const labelledBy = defined(editable().getAttribute("aria-labelledby"));
  expect(document.getElementById(labelledBy)?.textContent).toContain(
    "Biography",
  );
});

it("takes no edit while disabled, and takes them again after", async () => {
  await mountEditor();
  const editor = editable();
  const bold = defined(
    host.querySelector<HTMLButtonElement>(
      `button[title="${t("dms.form.richtext.toolbar.bold")}"]`,
    ),
  );
  isDisabled.value = true;
  await nextTick();
  expect(editor.getAttribute("contenteditable")).toBe("false");
  expect(bold.disabled).toBe(true);
  isDisabled.value = false;
  await nextTick();
  expect(editor.getAttribute("contenteditable")).toBe("true");
  expect(bold.disabled).toBe(false);
});

it("draws the bar of a quote in the border's own width and colour", async () => {
  await mountEditor();
  expect([...editable().classList]).toEqual(
    expect.arrayContaining([
      "[&_blockquote]:border-l-[calc(var(--border-width-thin)*4)]",
      "[&_blockquote]:border-default",
    ]),
  );
});
