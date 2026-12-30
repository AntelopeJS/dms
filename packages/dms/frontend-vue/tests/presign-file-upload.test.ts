// @vitest-environment jsdom
import {
  type App,
  Suspense,
  computed,
  createApp,
  defineComponent,
  h,
  inject,
  nextTick,
  onBeforeUnmount,
  ref,
  useId,
  watch,
} from "vue";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { ImageItemValue } from "../layers/dms-core/app/types/image";
import InputFile from "../layers/dms-ui/app/components/form/components/InputFile.vue";
import InputImage from "../layers/dms-ui/app/components/form/components/InputImage.vue";
import { presignFileUpload } from "../layers/dms-ui/app/composables/form/useUploadWithProgress";
import { useFileReadUrls } from "../layers/dms-ui/app/composables/useFileReadUrls";
import {
  browserRuntime,
  mountInBrowser,
  stubApiData,
} from "./helpers/api-data-runtime";
import { installAuthSettingsRuntime } from "./helpers/auth-settings-runtime";
import { defined } from "./helpers/defined";
import { Passthrough } from "./helpers/passthrough";

const PRESIGN_RESPONSE = {
  uploadUrl: "https://storage.test/presigned",
  resourceKey: "staged/file-key",
  headers: { "Content-Type": "application/octet-stream" },
};

let app: App | undefined;
let host: HTMLDivElement;

async function flush(ticks = 6): Promise<void> {
  for (let tick = 0; tick < ticks; tick++) await nextTick();
  await new Promise((resolve) => setTimeout(resolve));
}

class ImmediateUploadXhr {
  status = 200;
  upload = {};
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;
  open = vi.fn();
  setRequestHeader = vi.fn();
  send = vi.fn(() => {
    this.onload?.();
  });
}

function stubFormGlobals(
  authFetch: Parameters<typeof stubApiData>[0],
  uploadWithProgress: ReturnType<typeof vi.fn>,
) {
  for (const [name, value] of Object.entries({
    computed,
    ref,
    watch,
    inject,
    useId,
    onBeforeUnmount,
    onMounted: () => undefined,
    useDmsCookie: () => ref("linux"),
    CONTENT_LANGUAGE_HEADER: "x-content-language",
    useI18n: () => ({ t: (key: string) => key }),
    useApiErrorPresenter: () => ({
      presentError: vi.fn(),
      resolveError: vi.fn(),
    }),
    useFormField: () => ({
      emitFormChange: vi.fn(),
      color: ref(undefined),
      highlight: ref(undefined),
      ariaAttrs: ref({}),
    }),
    useUploadWithProgress: () => ({ uploadWithProgress }),
    URL: {
      ...URL,
      createObjectURL: () => "blob:preview",
      revokeObjectURL: () => undefined,
    },
  })) {
    vi.stubGlobal(name, value);
  }
  stubApiData(authFetch);
}

beforeEach(() => {
  host = document.createElement("div");
  document.body.appendChild(host);
});

afterEach(() => {
  app?.unmount();
  app = undefined;
  host.remove();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it("presignFileUpload posts filename, size, mimetype and optional uploadToken to /api/files/presign", async () => {
  const authFetch = vi.fn().mockResolvedValue(PRESIGN_RESPONSE);
  const file = new File(["hello"], "note.txt", { type: "text/plain" });

  expect(await presignFileUpload(authFetch, file, "tok-direct")).toEqual(
    PRESIGN_RESPONSE,
  );
  expect(authFetch).toHaveBeenCalledWith("/api/files/presign", {
    method: "POST",
    body: {
      filename: "note.txt",
      size: file.size,
      mimetype: "text/plain",
      uploadToken: "tok-direct",
    },
  });

  authFetch.mockClear();
  await presignFileUpload(authFetch, file);
  expect(authFetch).toHaveBeenCalledWith("/api/files/presign", {
    method: "POST",
    body: {
      filename: "note.txt",
      size: file.size,
      mimetype: "text/plain",
      uploadToken: undefined,
    },
  });
});

it("ProfilePersonalInfo avatar upload posts filename, size, mimetype and uploadToken to /api/files/presign", async () => {
  installAuthSettingsRuntime();
  const authFetch = vi.fn(async (url: string) => {
    if (url === "/settings/user/profile")
      return { name: "Bea", email: "bea@example.test", avatar: null };
    if (url === "/api/files/presign") return PRESIGN_RESPONSE;
    return { url: "https://files.test/avatar.png", filename: "avatar.png" };
  });
  vi.stubGlobal("XMLHttpRequest", ImmediateUploadXhr);
  vi.stubGlobal("useI18n", () => ({ t: (key: string) => key }));
  vi.stubGlobal("useTranslation", () => ({
    processApiMessage: (key: string) => key,
  }));
  vi.stubGlobal("useApiErrorPresenter", () => ({
    presentError: vi.fn(),
    resolveError: vi.fn(),
  }));
  vi.stubGlobal("useCurrentUser", () => ({
    user: ref({ name: "Bea", email: "bea@example.test" }),
    refresh: async () => undefined,
  }));
  vi.stubGlobal("useFileReadUrls", useFileReadUrls);
  stubApiData(authFetch);

  const { default: ProfilePersonalInfo } =
    await import("../layers/dms-layout/app/entries/components/pages/settings/profile/ProfilePersonalInfo");
  const Wrapper = defineComponent({
    setup: () => () =>
      h(Suspense, null, {
        default: () =>
          h(ProfilePersonalInfo, {
            endpoint: "/settings/user/profile",
            avatarField: {
              component: { options: { uploadToken: "tok-avatar" } },
            },
          }),
      }),
  });
  const mounted = mountInBrowser(Wrapper, (instance) => {
    for (const name of ["DmsCardPanel", "DmsFieldRow", "DmsLink"])
      instance.component(name, Passthrough);
    for (const name of [
      "UIcon",
      "USkeleton",
      "DmsFieldError",
      "UBadge",
      "UAvatar",
      "DmsSaveBar",
      "UInput",
    ])
      instance.component(name, () => null);
    instance.component(
      "UButton",
      defineComponent({
        props: { label: String },
        setup: (props) => () => h("button", { "data-label": props.label }),
      }),
    );
  });
  app = mounted.app;
  await flush();

  const file = new File(["avatar-bytes"], "avatar.png", {
    type: "image/png",
  });
  const openDialog = vi
    .spyOn(HTMLInputElement.prototype, "click")
    .mockImplementation(() => undefined);
  defined(
    mounted.container.querySelector<HTMLButtonElement>(
      '[data-label="page.settings.profile.avatar_upload"]',
    ),
  ).click();
  await flush();
  const input = openDialog.mock.contexts[0];
  openDialog.mockRestore();
  if (!(input instanceof HTMLInputElement))
    throw new Error("No file dialog opened");
  Object.defineProperty(input, "files", { configurable: true, value: [file] });
  input.dispatchEvent(new Event("change"));
  await flush();

  expect(authFetch).toHaveBeenCalledWith("/api/files/presign", {
    method: "POST",
    body: {
      filename: "avatar.png",
      size: file.size,
      mimetype: "image/png",
      uploadToken: "tok-avatar",
    },
  });
});

it("InputImage posts filename, size, mimetype and uploadToken without requiring extra useUploadWithProgress exports", async () => {
  const authFetch = vi.fn().mockResolvedValue(PRESIGN_RESPONSE);
  const uploadWithProgress = vi.fn().mockResolvedValue(undefined);
  const updates: Array<ImageItemValue | ImageItemValue[] | null> = [];
  stubFormGlobals(authFetch, uploadWithProgress);

  app = createApp({
    render: () =>
      h(InputImage, {
        uploadToken: "tok-image",
        "onUpdate:modelValue": (
          value: ImageItemValue | ImageItemValue[] | null,
        ) => updates.push(value),
      }),
  });
  browserRuntime(app);
  for (const [name, tag] of [
    ["UIcon", "i"],
    ["UButton", "button"],
    ["UInput", "input"],
    ["UModal", "div"],
    ["UTooltip", "span"],
    ["i18n-t", "span"],
    ["DmsFieldError", "p"],
  ]) {
    app.component(name, defineComponent({ setup: () => () => h(tag) }));
  }
  app.mount(host);
  await flush();

  const file = new File(["image-bytes"], "banner.png", {
    type: "image/png",
  });
  const zone = defined(host.querySelector("button"));
  const event = new Event("drop", { bubbles: true, cancelable: true });
  Object.defineProperty(event, "dataTransfer", {
    value: { files: [file] },
  });
  zone.dispatchEvent(event);
  await flush();

  expect(authFetch).toHaveBeenCalledWith("/api/files/presign", {
    method: "POST",
    body: {
      filename: "banner.png",
      size: file.size,
      mimetype: "image/png",
      uploadToken: "tok-image",
    },
  });
  expect(uploadWithProgress).toHaveBeenCalledWith(
    PRESIGN_RESPONSE,
    file,
    expect.any(Function),
  );
  expect(updates).toEqual([{ key: PRESIGN_RESPONSE.resourceKey }]);
});

it("InputFile posts filename, size, mimetype and uploadToken without requiring extra useUploadWithProgress exports", async () => {
  const authFetch = vi.fn(async (url: string) =>
    url === "/api/files/presign"
      ? PRESIGN_RESPONSE
      : {
          resourceKey: PRESIGN_RESPONSE.resourceKey,
          filename: "report.pdf",
          size: 9,
          mimetype: "application/pdf",
          url: "https://storage.test/report.pdf",
        },
  );
  const uploadWithProgress = vi.fn().mockResolvedValue(undefined);
  const updates: Array<string | string[] | null> = [];
  stubFormGlobals(authFetch, uploadWithProgress);

  let triggerSelect: ((file: File) => void) | undefined;
  const FileUploadStub = defineComponent({
    emits: ["update:modelValue"],
    setup(_, { emit }) {
      triggerSelect = (file: File) => emit("update:modelValue", file);
      return () => h("div");
    },
  });

  app = createApp({
    render: () =>
      h(InputFile, {
        uploadToken: "tok-file",
        "onUpdate:modelValue": (value: string | string[] | null) =>
          updates.push(value),
      }),
  });
  app.config.globalProperties.$t = (key: string) => key;
  app.component("UFileUpload", FileUploadStub);
  for (const [name, tag] of [
    ["DmsFieldError", "p"],
    ["UIcon", "i"],
    ["UButton", "button"],
    ["ULink", "a"],
  ]) {
    app.component(name, defineComponent({ setup: () => () => h(tag) }));
  }
  app.mount(host);
  await flush();

  const file = new File(["pdf-bytes"], "report.pdf", {
    type: "application/pdf",
  });
  defined(triggerSelect)(file);
  await flush();

  expect(authFetch).toHaveBeenCalledWith("/api/files/presign", {
    method: "POST",
    body: {
      filename: "report.pdf",
      size: file.size,
      mimetype: "application/pdf",
      uploadToken: "tok-file",
    },
  });
  expect(uploadWithProgress).toHaveBeenCalledWith(
    PRESIGN_RESPONSE,
    file,
    expect.any(Function),
  );
  expect(updates).toEqual([PRESIGN_RESPONSE.resourceKey]);
});
