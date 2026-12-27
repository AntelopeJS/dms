// @vitest-environment jsdom
import {
  computed,
  createApp,
  defineComponent,
  h,
  inject,
  nextTick,
  onScopeDispose,
  ref,
  shallowReactive,
  watch,
} from "vue";
import { createI18n } from "vue-i18n";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import FileInput from "../layers/dms-ui/app/components/form/components/InputFile.vue";
import en from "../layers/dms-ui/app/entries/i18n/locales/ui-en-GB.json";
import fr from "../layers/dms-ui/app/entries/i18n/locales/ui-fr-FR.json";
import {
  type ApiAnswer,
  browserRuntime,
  stubApiData,
} from "./helpers/api-data-runtime";

const STORED_KEY = "files/profile/avatar.pdf";
const authFetch = vi.fn();
const emitted = vi.fn();

function translator(locale: "en" | "fr") {
  const i18n = createI18n({
    legacy: false,
    locale,
    fallbackLocale: "en",
    messages: { en, fr },
  });
  return i18n.global.t;
}

const passthrough = defineComponent({
  inheritAttrs: false,
  setup:
    (_, { slots }) =>
    () =>
      h("span", slots.default?.()),
});

interface MountOptions {
  modelValue?: string | null;
  locale?: "en" | "fr";
}

function mountFile(options: MountOptions = {}) {
  const modelValue = "modelValue" in options ? options.modelValue : STORED_KEY;
  if (options.locale) {
    const t = translator(options.locale);
    vi.stubGlobal("useI18n", () => ({ t }));
  }
  let selectFile: ((file: File) => void) | undefined;
  const app = createApp({
    render: () => h(FileInput, { modelValue, "onUpdate:modelValue": emitted }),
  });
  app.config.globalProperties.$t = (key: string) => key;
  browserRuntime(app);
  app.component(
    "UFileUpload",
    defineComponent({
      inheritAttrs: false,
      props: { disabled: Boolean },
      emits: ["update:modelValue"],
      setup(props, { emit, slots }) {
        selectFile = (file: File) => emit("update:modelValue", file);
        return () =>
          h(
            "span",
            { "data-drop-zone": "", "aria-disabled": props.disabled },
            slots.default?.(),
          );
      },
    }),
  );
  app.component("DmsFieldError", passthrough);
  app.component("ULink", passthrough);
  app.component(
    "UButton",
    defineComponent({
      inheritAttrs: false,
      setup:
        (_, { attrs }) =>
        () =>
          h("button", attrs),
    }),
  );
  app.component(
    "UIcon",
    defineComponent({
      props: { name: String },
      setup: (props) => () => h("i", { "data-icon": props.name }),
    }),
  );
  const container = document.createElement("div");
  app.mount(container);
  return {
    app,
    container,
    selectFile: (file: File) => selectFile?.(file),
  };
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("ref", ref);
  vi.stubGlobal("computed", computed);
  vi.stubGlobal("watch", watch);
  vi.stubGlobal("inject", inject);
  vi.stubGlobal("onScopeDispose", onScopeDispose);
  vi.stubGlobal("FORM_FIELD_LOADING_KEY", Symbol());
  vi.stubGlobal("FORM_CONTENT_LANGUAGE_KEY", Symbol());
  vi.stubGlobal("CONTENT_LANGUAGE_HEADER", "x-content-language");
  vi.stubGlobal("shallowReactive", shallowReactive);
  stubApiData(authFetch);
  vi.stubGlobal("useUploadWithProgress", () => ({
    uploadWithProgress: vi.fn(),
  }));

  vi.stubGlobal("useFormField", () => ({
    emitFormChange: vi.fn(),
    color: ref(undefined),
    highlight: ref(undefined),
    ariaAttrs: ref(undefined),
  }));
  vi.stubGlobal("useI18n", () => ({ t: (key: string) => key }));
  vi.stubGlobal("useToast", () => ({
    add: vi.fn(() => ({ id: crypto.randomUUID() })),
    update: vi.fn(),
    remove: vi.fn(),
  }));
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});

it("marks a stored file whose metadata cannot be read as unavailable", async () => {
  authFetch.mockRejectedValue(new Error("404"));
  const { app, container } = mountFile();
  await vi.advanceTimersByTimeAsync(0);

  expect(container.textContent).toContain("dms.form.file.file_unavailable");
  expect(
    container.querySelector('[data-icon="i-lucide-file-check"]'),
  ).toBeNull();
  expect(
    container.querySelector('[data-icon="i-lucide-alert-circle"]'),
  ).not.toBeNull();
  app.unmount();
});

it("clears the unavailable state once a retry reads the file", async () => {
  authFetch.mockRejectedValueOnce(new Error("503")).mockResolvedValueOnce({
    resourceKey: STORED_KEY,
    filename: "avatar.pdf",
    size: 2048,
    mimetype: "application/pdf",
    url: "https://example.test/avatar.pdf",
  });
  const { app, container } = mountFile();
  await vi.advanceTimersByTimeAsync(0);
  expect(container.textContent).toContain("dms.form.file.file_unavailable");

  await vi.advanceTimersByTimeAsync(1000);

  expect(container.textContent).not.toContain("dms.form.file.file_unavailable");
  expect(container.textContent).toContain("avatar.pdf");
  expect(
    container.querySelector('[data-icon="i-lucide-file-check"]'),
  ).not.toBeNull();
  app.unmount();
});

it.each([
  {
    locale: "en" as const,
    expectedLoading: `Remove ${STORED_KEY}`,
    expectedLoaded: "Remove avatar.pdf",
  },
  {
    locale: "fr" as const,
    expectedLoading: `Retirer ${STORED_KEY}`,
    expectedLoaded: "Retirer avatar.pdf",
  },
])(
  "names the uploaded file's remove button in $locale, falling back to the key while metadata loads",
  async ({ locale, expectedLoading, expectedLoaded }) => {
    let resolveMetadata: ((value: ApiAnswer) => void) | undefined;
    authFetch.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveMetadata = resolve;
        }),
    );

    const { app, container } = mountFile({ locale });
    await nextTick();
    expect(container.querySelector("button")?.getAttribute("aria-label")).toBe(
      expectedLoading,
    );

    resolveMetadata?.({
      resourceKey: STORED_KEY,
      filename: "avatar.pdf",
      size: 2048,
      mimetype: "application/pdf",
      url: "https://example.test/avatar.pdf",
    });
    await vi.advanceTimersByTimeAsync(0);
    await nextTick();

    expect(container.querySelector("button")?.getAttribute("aria-label")).toBe(
      expectedLoaded,
    );
    app.unmount();
  },
);

it.each([
  { locale: "en" as const, expected: "Remove broken.pdf" },
  { locale: "fr" as const, expected: "Retirer broken.pdf" },
])(
  "names a failed upload's remove button in $locale",
  async ({ locale, expected }) => {
    authFetch.mockRejectedValueOnce(new Error("500"));

    const { app, container, selectFile } = mountFile({
      locale,
      modelValue: null,
    });
    selectFile(new File(["data"], "broken.pdf", { type: "application/pdf" }));
    await vi.advanceTimersByTimeAsync(0);
    await nextTick();

    expect(container.querySelector("button")?.getAttribute("aria-label")).toBe(
      expected,
    );
    app.unmount();
  },
);

it("takes another file after a failed upload, and none while one is running", async () => {
  const { app, container, selectFile } = mountFile({ modelValue: null });
  const isDropZoneDisabled = () =>
    container.querySelector("[data-drop-zone]")?.getAttribute("aria-disabled");
  let fail: (error: Error) => void = () => {};
  authFetch.mockImplementationOnce(
    () =>
      new Promise((_resolve, reject) => {
        fail = reject;
      }),
  );
  selectFile(new File(["data"], "broken.pdf", { type: "application/pdf" }));
  await vi.advanceTimersByTimeAsync(0);
  expect(isDropZoneDisabled()).toBe("true");
  fail(new Error("500"));
  await vi.advanceTimersByTimeAsync(0);
  expect(container.textContent).toContain("broken.pdf");
  expect(isDropZoneDisabled()).toBe("false");
  app.unmount();
});

it("uploads a file over plain HTTP, where crypto.randomUUID does not exist", async () => {
  vi.stubGlobal("crypto", {});
  authFetch.mockResolvedValue({
    resourceKey: "staging/new.pdf",
    filename: "new.pdf",
    size: 4,
    mimetype: "application/pdf",
    url: "https://example.test/new.pdf",
  });
  const { app, selectFile } = mountFile({ modelValue: null });
  selectFile(new File(["data"], "new.pdf", { type: "application/pdf" }));
  await vi.advanceTimersByTimeAsync(0);
  expect(emitted).toHaveBeenCalledWith("staging/new.pdf");
  app.unmount();
});
