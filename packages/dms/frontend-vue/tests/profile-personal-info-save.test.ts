// @vitest-environment jsdom
/**
 * Saving the profile's personal information through the runtime's real async
 * data: what each save sends, and what the form shows once a background read
 * of a return to the page answers.
 *
 * @packageDocumentation
 */
import { defineComponent, h, nextTick, ref, Suspense, type App } from "vue";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mountInBrowser, stubApiData } from "./helpers/api-data-runtime";
import { useFileReadUrls } from "../layers/dms-ui/app/composables/useFileReadUrls";
import { installAuthSettingsRuntime } from "./helpers/auth-settings-runtime";
import { defined } from "./helpers/defined";
import { stubObjectUrls } from "./helpers/object-urls";

const ENDPOINT = "/settings/user/profile";
const PRESIGN = "/api/files/presign";

interface StoredProfile {
  name: string;
  email: string;
  avatar: { key: string } | null;
}
interface Request {
  method?: string;
  body?: Partial<StoredProfile>;
}

let stored: StoredProfile;
let isReadFailing: boolean;
/** What a profile read, save and upload wait for before they answer. */
interface Holds {
  read?: Promise<void>;
  save?: Promise<void>;
  upload?: Promise<void>;
}
let holds: Holds;
const saves: Partial<StoredProfile>[] = [];
const objectUrls = stubObjectUrls();

const readProfile = async () => {
  const answer = structuredClone(stored);
  await holds.read;
  await new Promise((done) => setTimeout(done, 5));
  if (isReadFailing) throw new Error("bad gateway");
  return { ...answer };
};

/** Keeps a picture the body leaves out and drops it on `null`, as the backend does. */
const saveProfile = async (body: Request["body"]) => {
  const submitted = { ...body };
  if (submitted.avatar === undefined) delete submitted.avatar;
  saves.push(submitted);
  stored = { ...stored, ...submitted };
  const answer = { ...stored };
  await holds.save;
  return answer;
};

const authFetch = vi.fn(async (url: string, options: Request = {}) => {
  if (url === ENDPOINT)
    return options.method === "POST"
      ? saveProfile(options.body)
      : readProfile();
  if (url === PRESIGN) {
    await holds.upload;
    return { uploadUrl: "/upload", resourceKey: "staged/new.png", headers: {} };
  }
  return { url: "https://files.test/picture.png", filename: "picture.png" };
});

class UploadedRequest {
  status = 200;
  upload = {};
  onload: () => void = () => {};
  open(): void {}
  send(): void {
    this.onload();
  }
}

const Slots = defineComponent({
  setup:
    (_, { slots }) =>
    () =>
      h("div", slots.default?.()),
});
const Input = defineComponent({
  props: { modelValue: String, id: String },
  emits: ["update:modelValue"],
  setup:
    (props, { emit }) =>
    () =>
      h("input", {
        id: props.id,
        value: props.modelValue,
        onInput: (event: Event) => {
          if (event.target instanceof HTMLInputElement)
            emit("update:modelValue", event.target.value);
        },
      }),
});
const Button = defineComponent({
  props: { label: String },
  setup: (props) => () => h("button", { "data-label": props.label }),
});
const SaveBar = defineComponent({
  emits: ["save", "discard"],
  setup:
    (_, { emit }) =>
    () =>
      h("button", { "data-label": "save", onClick: () => emit("save") }),
});

function register(app: App): void {
  for (const name of ["DmsCardPanel", "DmsFieldRow", "DmsLink"])
    app.component(name, Slots);
  for (const name of [
    "UIcon",
    "USkeleton",
    "DmsFieldError",
    "UBadge",
    "UAvatar",
  ])
    app.component(name, () => null);
  app.component("UButton", Button);
  app.component("DmsSaveBar", SaveBar);
  app.component("UInput", Input);
}

const settle = async () => {
  for (let turn = 0; turn < 6; turn++) {
    await nextTick();
    await new Promise((done) => setTimeout(done, 5));
  }
};

/** A promise and what settles it, for an answer the test holds back. */
function hold() {
  let release = () => {};
  const held = new Promise<void>((done) => (release = done));
  return { held, release };
}

let app: App | undefined;
let page: HTMLElement;
const isPageShown = ref(true);

async function openPage(): Promise<void> {
  const { default: ProfilePersonalInfo } =
    await import("../layers/dms-layout/app/entries/components/pages/settings/profile/ProfilePersonalInfo");
  const Dashboard = defineComponent({
    setup: () => () =>
      h(Suspense, null, {
        default: () =>
          isPageShown.value
            ? h(ProfilePersonalInfo, { endpoint: ENDPOINT })
            : h("aside"),
      }),
  });
  const mounted = mountInBrowser(Dashboard, register);
  app = mounted.app;
  page = mounted.container;
  await settle();
}

async function leaveAndReturn(): Promise<void> {
  isPageShown.value = false;
  await settle();
  isPageShown.value = true;
  await settle();
}

const nameInput = () =>
  defined(page.querySelector<HTMLInputElement>("#profile-name"));

async function typeName(name: string): Promise<void> {
  nameInput().value = name;
  nameInput().dispatchEvent(new Event("input"));
  await nextTick();
}

async function press(label: string): Promise<void> {
  const button = page.querySelector<HTMLButtonElement>(
    `[data-label="${label}"]`,
  );
  defined(button).click();
  await settle();
}

async function pickPicture(): Promise<void> {
  const openDialog = vi
    .spyOn(HTMLInputElement.prototype, "click")
    .mockImplementation(() => {});
  await press("page.settings.profile.avatar_upload");
  const input = openDialog.mock.contexts[0];
  openDialog.mockRestore();
  if (!(input instanceof HTMLInputElement))
    throw new Error("No file dialog opened");
  Object.defineProperty(input, "files", {
    configurable: true,
    value: [new File(["png"], "new.png", { type: "image/png" })],
  });
  input.dispatchEvent(new Event("change"));
  await settle();
}

beforeEach(() => {
  installAuthSettingsRuntime();
  stored = {
    name: "Bea",
    email: "bea@example.test",
    avatar: { key: "avatars/bea.png" },
  };
  isReadFailing = false;
  holds = {};
  saves.length = 0;
  isPageShown.value = true;
  vi.stubGlobal("CONTENT_LANGUAGE_HEADER", "x-content-language");
  vi.stubGlobal("XMLHttpRequest", UploadedRequest);
  vi.stubGlobal("useI18n", () => ({ t: (key: string) => key }));
  vi.stubGlobal("useToast", () => ({ add: vi.fn() }));
  vi.stubGlobal("useTranslation", () => ({
    processApiMessage: (key: string) => key,
  }));
  vi.stubGlobal("useApiErrorPresenter", () => ({
    presentError: vi.fn(),
    resolveError: vi.fn(),
  }));
  vi.stubGlobal("useCurrentUser", () => ({
    user: ref({ name: "Bea", email: "bea@example.test" }),
    refresh: async () => {},
  }));
  vi.stubGlobal("useFileReadUrls", useFileReadUrls);
  stubApiData(authFetch);
});

afterEach(() => {
  app?.unmount();
  app = undefined;
  vi.unstubAllGlobals();
  authFetch.mockClear();
});

describe("a name saved alone", () => {
  it("keeps the picture stored since the page was last read", async () => {
    await openPage();
    await pickPicture();
    await press("save");
    await leaveAndReturn();

    await typeName("Beatrice");
    await press("save");
    expect(stored).toMatchObject({
      name: "Beatrice",
      avatar: { key: "staged/new.png" },
    });

    await leaveAndReturn();
    expect(nameInput().value).toBe("Beatrice");
  });

  it("keeps the picture when the profile could not be read", async () => {
    isReadFailing = true;
    await openPage();
    await typeName("Beatrice");
    await press("save");
    expect(saves).toHaveLength(1);
    expect(stored.avatar).toEqual({ key: "avatars/bea.png" });
  });
});

it("releases a picked picture once it is replaced, removed or saved (fails when its object URL is kept)", async () => {
  await openPage();
  await pickPicture();
  await pickPicture();
  expect(objectUrls.revoked).toEqual(["blob:test-1"]);
  await press("page.settings.profile.avatar_remove");
  expect(objectUrls.revoked).toEqual(["blob:test-1", "blob:test-2"]);
  await pickPicture();
  await press("save");
  expect(objectUrls.revoked).toEqual(objectUrls.created.map(({ url }) => url));
});

it("deletes the picture the user removes", async () => {
  await openPage();
  await press("page.settings.profile.avatar_remove");
  await press("save");
  expect(saves).toEqual([{ name: "Bea", avatar: null }]);
});

describe("a profile read that answers late", () => {
  async function returnDuringRead() {
    await openPage();
    const read = hold();
    holds.read = read.held;
    stored = {
      ...stored,
      name: "Bea O.",
      avatar: { key: "avatars/other.png" },
    };
    await leaveAndReturn();
    return read;
  }

  it("shows in the fields left alone, and keeps the one being edited", async () => {
    const read = await returnDuringRead();
    await typeName("Beatrice");
    read.release();
    await settle();
    expect(nameInput().value).toBe("Beatrice");

    await press("save");
    expect(stored).toMatchObject({
      name: "Beatrice",
      avatar: { key: "avatars/other.png" },
    });
  });

  it("keeps a picture whose upload it interrupts", async () => {
    const read = await returnDuringRead();
    const upload = hold();
    holds.upload = upload.held;
    await pickPicture();
    read.release();
    await settle();
    expect(nameInput().value).toBe("Bea O.");

    upload.release();
    await settle();
    await press("save");
    expect(stored).toMatchObject({
      name: "Bea O.",
      avatar: { key: "staged/new.png" },
    });
  });

  it("never puts back what a save has replaced", async () => {
    const read = await returnDuringRead();
    await typeName("Beatrice");
    await press("save");
    read.release();
    await settle();
    expect(nameInput().value).toBe("Beatrice");
  });
});

it("keeps what is typed and picked while a save runs", async () => {
  await openPage();
  const running = hold();
  holds.save = running.held;
  await typeName("Beatrice");
  await press("save");
  await typeName("Beatrice Owner");
  await pickPicture();
  running.release();
  await settle();
  expect(nameInput().value).toBe("Beatrice Owner");

  await press("save");
  expect(stored).toMatchObject({
    name: "Beatrice Owner",
    avatar: { key: "staged/new.png" },
  });
});
