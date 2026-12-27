// @vitest-environment jsdom
import {
  computed,
  defineComponent,
  h,
  inject,
  nextTick,
  onBeforeUnmount,
  ref,
  useId,
  watch,
  type App,
} from "vue";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Image from "../layers/dms-ui/app/components/form/components/InputImage.vue";
import { FORM_CONTENT_LANGUAGE_KEY } from "../layers/dms-ui/app/composables/form/types/content-language";
import {
  mountInBrowser,
  serverRender,
  stubApiData,
} from "./helpers/api-data-runtime";
import { defined } from "./helpers/defined";

interface ImageValue {
  key: string;
  alt?: string;
  principal?: boolean;
}

type ImageProps = InstanceType<typeof Image>["$props"];

const emit = vi.fn();
const authFetch = vi.fn();
const upload = vi.fn();
const mounted: App[] = [];
const original: ImageValue = {
  key: "legacy/private.png",
  alt: "Original",
  principal: true,
};
const sibling: ImageValue = { key: "visible/sibling.png", alt: "Sibling" };

function registerUi(app: App) {
  app.component(
    "UButton",
    defineComponent({
      props: { label: String, icon: String },
      setup: (props) => () =>
        h("button", { "data-icon": props.icon }, props.label),
    }),
  );
  app.component("UIcon", defineComponent({ setup: () => () => h("span") }));
  app.component(
    "UTooltip",
    defineComponent({
      props: { text: { type: String } },
      setup:
        (_, { slots }) =>
        () =>
          slots.default?.(),
    }),
  );
  app.component("UInput", defineComponent({ setup: () => () => h("input") }));
  app.component(
    "UTextarea",
    defineComponent({ setup: () => () => h("textarea") }),
  );
  app.component("UModal", defineComponent({ setup: () => () => null }));
}

function mountImage(
  values = [original, sibling],
  multiple = true,
  max?: number,
) {
  const model = ref(values);
  const { app, container } = mountInBrowser(
    {
      render: () =>
        h(Image, {
          modelValue: multiple ? model.value : model.value[0],
          multiple,
          max,
          "onUpdate:modelValue": emit,
        }),
    },
    (app) => {
      registerUi(app);
      app.provide(FORM_CONTENT_LANGUAGE_KEY, "*");
    },
  );
  mounted.push(app);
  return { container, model };
}

function button(container: HTMLElement, control: string): HTMLButtonElement {
  const result = Array.from(container.querySelectorAll("button")).find(
    (element) => (element.textContent || element.dataset.icon) === control,
  );
  if (!result) throw new Error(`Missing button ${control}`);
  return result;
}

function paste(container: HTMLElement, name: string) {
  const file = new File(["bytes"], name, { type: "image/png" });
  const event = new Event("paste", { bubbles: true });
  Object.defineProperty(event, "clipboardData", {
    value: { items: [{ type: file.type, getAsFile: () => file }] },
  });
  defined(container.firstElementChild).dispatchEvent(event);
}

const settle = async () => {
  for (let tick = 0; tick < 5; tick++) await nextTick();
  await new Promise((done) => setTimeout(done, 0));
};

beforeEach(() => {
  vi.stubEnv("SSR", false);
  authFetch.mockImplementation((_url, options) =>
    options.query?.resourceKey === original.key
      ? Promise.reject(
          Object.assign(new Error("Forbidden"), { statusCode: 403 }),
        )
      : Promise.resolve({
          url: "https://example.test/sibling.png",
          filename: "Sibling",
          size: 10,
        }),
  );
  for (const [name, value] of Object.entries({
    computed,
    inject,
    onBeforeUnmount,
    ref,
    useId,
    watch,
  })) {
    vi.stubGlobal(name, value);
  }
  vi.stubGlobal("CONTENT_LANGUAGE_HEADER", "x-content-language");
  stubApiData(authFetch);
  vi.stubGlobal("useUploadWithProgress", () => ({
    uploadWithProgress: upload,
  }));
  vi.stubGlobal("useFormField", () => ({
    emitFormChange: vi.fn(),
    color: ref(undefined),
    ariaAttrs: ref(undefined),
  }));
  vi.stubGlobal("useI18n", () => ({ t: (key: string) => key }));
  vi.stubGlobal(
    "useDmsCookie",
    <Value>(_key: string, options: { default: () => Value }) =>
      ref(options.default()),
  );
  vi.stubGlobal("useToast", () => ({ add: vi.fn() }));
  vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:new-image");
  vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => undefined);
});

afterEach(() => {
  mounted.splice(0).forEach((app) => app.unmount());
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.resetAllMocks();
});

it("preserves a denied image when another image is removed", async () => {
  const { container } = mountImage();
  await settle();
  expect(container.textContent).toContain("dms.form.image.file_unavailable");
  button(container, "i-lucide-trash-2").click();
  expect(emit).toHaveBeenLastCalledWith([original]);
});

it("preserves a denied image on value echo without replacing its rendered tile", async () => {
  const { container, model } = mountImage();
  await settle();
  const tile = container.querySelector('[draggable="true"]');
  model.value = [{ ...original }, { ...sibling }];
  await nextTick();
  expect(container.querySelector('[draggable="true"]')).toBe(tile);
  expect(container.textContent).toContain("dms.form.image.file_unavailable");
  button(container, "i-lucide-star").click();
  expect(emit).toHaveBeenLastCalledWith([
    { ...original, principal: undefined },
    { ...sibling, principal: true },
  ]);
});

it("shows its stored images and takes a new one over plain HTTP, where crypto.randomUUID does not exist", async () => {
  vi.stubGlobal("crypto", {});
  const { container } = mountImage();
  await settle();
  authFetch.mockResolvedValueOnce({ resourceKey: "staging/new.png" });
  paste(container, "new.png");
  await settle();
  expect(emit).toHaveBeenLastCalledWith([
    original,
    { ...sibling, principal: undefined },
    { key: "staging/new.png", alt: undefined, principal: undefined },
  ]);
});

it.each([
  {
    multiple: true,
    names: [
      "dms.form.image.set_principal",
      "dms.form.image.edit_alt",
      "dms.form.image.delete",
    ],
  },
  {
    multiple: false,
    names: ["dms.form.image.replace", "dms.form.image.delete"],
  },
])(
  "names the icon buttons over an image (multiple: $multiple)",
  async ({ multiple, names }) => {
    const { container } = mountImage([sibling], multiple);
    await settle();
    const iconButtons = [
      ...container.querySelectorAll("button[data-icon]:empty"),
    ];
    expect(
      iconButtons.map((element) => element.getAttribute("aria-label")),
    ).toEqual(names);
  },
);

it("removes a denied reference only when explicitly removed", async () => {
  const { container } = mountImage();
  await settle();
  button(container, "dms.form.image.delete").click();
  expect(emit).toHaveBeenLastCalledWith([{ ...sibling, principal: true }]);
});

it("excludes a failed new upload while retaining existing references", async () => {
  const { container } = mountImage();
  await settle();
  authFetch.mockRejectedValueOnce(new Error("Upload failed"));
  paste(container, "new.png");
  await settle();
  expect(container.textContent).toContain("dms.form.image.upload_failed");
  expect(container.textContent).toContain("new.png");
  expect(upload).not.toHaveBeenCalled();
  button(container, "i-lucide-star").click();
  expect(emit).toHaveBeenLastCalledWith([
    { ...original, principal: undefined },
    { ...sibling, principal: true },
  ]);
});

it("gives back the place of a failed upload deleted from a full gallery, its other images untouched", async () => {
  const { container } = mountImage([sibling], true, 2);
  await settle();
  const addButton = () => container.querySelector("button:not([data-icon])");
  authFetch.mockRejectedValueOnce(new Error("Upload failed"));
  paste(container, "new.png");
  await settle();
  expect(addButton()).toBeNull();
  button(container, "dms.form.image.delete").click();
  await settle();
  expect(container.textContent).not.toContain("new.png");
  expect(addButton()).not.toBeNull();
  expect(emit).not.toHaveBeenCalled();
});

it("keeps the denied image and its explicit deletion control in rendered markup", async () => {
  authFetch.mockRejectedValue(
    Object.assign(new Error("Forbidden"), { statusCode: 403 }),
  );
  vi.stubEnv("SSR", true);
  const { html } = await serverRender(
    {
      render: () =>
        h(Image, {
          modelValue: [original],
          multiple: true,
          "onUpdate:modelValue": emit,
        }),
    },
    registerUi,
  );
  expect(html).toContain("dms.form.image.file_unavailable");
  expect(html).not.toContain("dms.form.image.upload_failed");
  expect(html).toContain("dms.form.image.delete</button>");
  expect(emit).not.toHaveBeenCalled();
});

it("refreshes an expiring image preview and retries a transient failure", async () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-09-14T12:00:00Z"));
  authFetch
    .mockReset()
    .mockResolvedValueOnce({
      url: "https://example.test/first.png",
      filename: "First",
      size: 10,
      expiresAt: Date.now() + 60000,
    })
    .mockRejectedValueOnce(new Error("temporary"))
    .mockResolvedValueOnce({
      url: "https://example.test/refreshed.png",
      filename: "Refreshed",
      size: 10,
      expiresAt: Date.now() + 60000,
    });
  const { container } = mountImage([original]);
  await vi.advanceTimersByTimeAsync(0);
  await vi.advanceTimersByTimeAsync(55000);
  expect(container.querySelector("img")?.getAttribute("src")).toBe(
    "https://example.test/first.png",
  );
  await vi.advanceTimersByTimeAsync(1000);
  expect(container.querySelector("img")?.getAttribute("src")).toBe(
    "https://example.test/refreshed.png",
  );
  expect(defined(authFetch.mock.calls[0])[1].headers).toEqual({
    "x-content-language": "*",
  });
});

function pasteImage(container: HTMLElement, name: string) {
  const file = new File(["bytes"], name, { type: "image/png" });
  const paste = new Event("paste", { bubbles: true });
  Object.defineProperty(paste, "clipboardData", {
    value: { items: [{ type: file.type, getAsFile: () => file }] },
  });
  defined(container.firstElementChild).dispatchEvent(paste);
}

describe("a single image being replaced", () => {
  const stored = { key: "files/stored.png", alt: "Stored" };
  let model = ref<ImageProps["modelValue"]>(stored);
  let uploads = new Map<string, () => void>();

  async function openSingle() {
    model = ref<ImageProps["modelValue"]>(stored);
    uploads = new Map();
    authFetch.mockImplementation(async (url, options) =>
      url.endsWith("/presign")
        ? { resourceKey: `staging/${options.body.filename}` }
        : { url: "https://example.test/x.png", filename: "x", size: 10 },
    );
    upload.mockImplementation(
      (_presign, file: File) =>
        new Promise<void>((resolve) => uploads.set(file.name, resolve)),
    );
    const { app, container } = mountInBrowser(
      {
        render: () =>
          h(Image, {
            modelValue: model.value,
            "onUpdate:modelValue": (value: ImageProps["modelValue"]) => {
              emit(value);
              model.value = value;
            },
          }),
      },
      registerUi,
    );
    mounted.push(app);
    await settle();
    return container;
  }

  it("keeps the field as it is when an upload replaced since lands", async () => {
    const container = await openSingle();
    pasteImage(container, "first.png");
    await settle();
    pasteImage(container, "second.png");
    await settle();
    defined(uploads.get("first.png"))();
    await settle();
    expect(emit).not.toHaveBeenCalled();
    defined(uploads.get("second.png"))();
    await settle();
    expect(model.value).toMatchObject({ key: "staging/second.png" });
  });

  it("keeps the replacement uploading when the record is read again", async () => {
    const container = await openSingle();
    pasteImage(container, "first.png");
    await settle();
    model.value = { ...stored };
    await settle();
    defined(uploads.get("first.png"))();
    await settle();
    expect(model.value).toMatchObject({ key: "staging/first.png" });
  });
});
