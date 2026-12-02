// @vitest-environment jsdom
import {
  computed,
  createApp,
  defineComponent,
  h,
  onBeforeUnmount,
  onMounted,
  ref,
  watch,
  type App,
  type Component,
} from "vue";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type {
  StoreListing,
  StoreListingEntry,
} from "../layers/dms-core/app/types/module-store";
import {
  ConfirmActionError,
  type ConfirmOptions,
} from "../layers/dms-ui/app/composables/confirm/types";
import type { StoreModuleInstaller } from "../layers/dms-ui/app/entries/composables/block-preview/storeModuleInstaller";
import { useMockupStoreInstaller } from "../layers/dms-layout/app/composables/page/useMockupStoreInstaller";
import { mountInBrowser, stubApiData } from "./helpers/api-data-runtime";

/** The dialog the user answers: by default they confirm, which runs `onConfirm`. */
const confirm = vi.fn<(options: ConfirmOptions) => Promise<boolean>>();

const SAAS: StoreListingEntry = {
  id: "saas",
  package: "@antelopejs/dms-saas",
  icon: "i-ph-buildings",
  category: "business",
  title: "SaaS",
  description: "Workspaces",
  state: "available",
  source: "npm",
  updateAvailable: false,
  compatible: true,
  frontend: "none",
  missingInterfaces: [],
  dependents: [],
  usedByProject: false,
};

/** Answers `answers` in turn, then the last one for good. */
function inTurn(...answers: StoreListing[]): () => Promise<StoreListing> {
  let next = 0;
  return () => {
    const answer = answers[Math.min(next, answers.length - 1)];
    next += 1;
    return answer ? Promise.resolve(answer) : Promise.reject(new Error("none"));
  };
}

/** A listing with saas as `fields` say, no operation running unless `busy`. */
function listing(
  fields: Partial<StoreListingEntry>,
  busy = false,
): StoreListing {
  return {
    enabled: true,
    busy,
    modules: [{ ...SAAS, ...fields }],
    interfaceVersion: "1.0.0",
    dev: true,
  };
}

const authFetch = vi.fn<(url: string) => Promise<StoreListing>>();
const reload = vi.fn<() => void>();
const presentError = vi.fn();
const mounted: App[] = [];
const location = window.location;

/** Mounts a component that holds the installer, as the mockup's module store does. */
function mountInstaller(): StoreModuleInstaller {
  let installer: StoreModuleInstaller | undefined;
  const { app } = mountInBrowser(
    defineComponent({
      setup() {
        installer = useMockupStoreInstaller();
        return () => h("div");
      },
    }),
  );
  mounted.push(app);
  if (!installer) throw new Error("the installer was not set up");
  return installer;
}

/** The text a confirmation's body draws, its form controls drawn as their choices. */
function bodyText({ body }: ConfirmOptions): string {
  const container = document.createElement("div");
  const app = createApp({ render: () => body?.() });
  app.component(
    "URadioGroup",
    (props: { items: { label: string; description?: string }[] }) =>
      h(
        "ul",
        props.items.map((item) =>
          h("li", `${item.label} ${item.description ?? ""}`),
        ),
      ),
  );
  app.component("UFormField", (_props, { slots }) => slots.default?.());
  app.component("UInput", () => null);
  app.component("UTextarea", () => null);
  app.mount(container);
  const text = container.textContent ?? "";
  app.unmount();
  return text;
}

beforeEach(() => {
  for (const [name, value] of Object.entries({
    computed,
    ref,
    watch,
    h,
    onMounted,
    onBeforeUnmount,
  }))
    vi.stubGlobal(name, value);
  vi.stubGlobal("useI18n", () => ({
    t: (key: string, params?: Record<string, string>) =>
      params ? `${key} ${Object.values(params).join(" ")}` : key,
  }));
  vi.stubGlobal("useTranslation", () => ({
    processI18n: (text: string) => text,
  }));
  vi.stubGlobal("useApiErrorPresenter", () => ({
    presentError,
    resolveError: vi.fn(),
  }));
  vi.stubGlobal("useIsOwner", () => computed(() => true));
  stubApiData(authFetch);
  Object.defineProperty(window, "location", {
    value: { reload },
    configurable: true,
  });
  vi.stubGlobal("useOverlay", () => ({
    create: (_component: Component, { props }: { props: ConfirmOptions }) => ({
      open: () => confirm(props),
    }),
  }));
  confirm.mockImplementation(async (options) => {
    await options.onConfirm?.({});
    return true;
  });
});

afterEach(() => {
  mounted.splice(0).forEach((app) => app.unmount());
  Object.defineProperty(window, "location", {
    value: location,
    configurable: true,
  });
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});

it("offers the modules that implement an interface the module needs and nothing running implements, as the Modules page does (fails when the mockup installs it with no choice of its dependencies)", async () => {
  authFetch.mockResolvedValue(
    listing({
      missingInterfaces: [
        {
          interfacePackage: "@antelopejs/interface-cache",
          candidates: [
            { name: "redis", package: "@antelopejs/redis" },
            { name: "memcached", package: "@antelopejs/memcached" },
          ],
        },
      ],
    }),
  );
  confirm.mockResolvedValue(false);
  const installer = mountInstaller();

  await installer.install("saas");

  expect(confirm).toHaveBeenCalledTimes(1);
  const [options] = confirm.mock.calls[0] ?? [];
  if (!options) throw new Error("no confirmation");
  const text = bodyText(options);
  expect(text).toContain("redis @antelopejs/redis");
  expect(text).toContain("memcached @antelopejs/memcached");
});

it("asks before installing a module that needs nothing more, and installs nothing when the user cancels (fails when a click installs at once)", async () => {
  authFetch.mockResolvedValue(listing({}));
  confirm.mockResolvedValue(false);
  const installer = mountInstaller();

  await installer.install("saas");

  expect(confirm).toHaveBeenCalledTimes(1);
  expect(confirm.mock.calls[0]?.[0].description).toContain(
    "@antelopejs/dms-saas",
  );
  expect(authFetch).not.toHaveBeenCalledWith(
    "/dms/store/install",
    expect.anything(),
  );
});

it("runs the store's install, and reloads the frame once the frontend serves the module, so its widgets and pages draw with no manual reload (fails when the frame keeps the frontend it had before the install)", async () => {
  authFetch.mockImplementation(
    inTurn(
      listing({}),
      listing({}),
      listing({ state: "busy" }, true),
      listing({ state: "active", frontend: "pending" }),
      listing({ state: "active", frontend: "synced" }),
    ),
  );
  const installer = mountInstaller();

  await installer.install("saas");

  expect(authFetch).toHaveBeenCalledWith("/dms/store/install", {
    method: "POST",
    body: { id: "saas" },
  });
  expect(installer.installing.value).toBe("saas");
  expect(reload).not.toHaveBeenCalled();
  await vi.waitFor(() => expect(reload).toHaveBeenCalledTimes(1), {
    timeout: 5000,
  });
});

it("says why an install it started failed, once the store is done with it (fails when a failed install leaves the card silent)", async () => {
  authFetch.mockImplementation(
    inTurn(
      listing({}),
      listing({}),
      listing({ state: "busy" }, true),
      listing({ state: "error", error: "no release for this dms-frontend" }),
    ),
  );
  const installer = mountInstaller();
  expect(installer.errorOf("saas")).toBeUndefined();

  await installer.install("saas");

  await vi.waitFor(
    () =>
      expect(installer.errorOf("saas")).toBe(
        "no release for this dms-frontend",
      ),
    { timeout: 5000 },
  );
  expect(installer.installing.value).toBeUndefined();
  expect(reload).not.toHaveBeenCalled();
});

it("says why the store's last install of a module failed and marks one the store still runs, after the frame reloaded mid-install (fails when a reload during an install leaves the card silent or offering a second install)", async () => {
  authFetch.mockResolvedValue({
    ...listing({}),
    modules: [
      { ...SAAS, state: "error", error: "no release for this dms-frontend" },
      { ...SAAS, id: "media", state: "busy" },
    ],
  });
  const installer = mountInstaller();

  await vi.waitFor(() =>
    expect(installer.errorOf("saas")).toBe("no release for this dms-frontend"),
  );
  expect(installer.installing.value).toBe("media");
});

it("words a refused install in the confirmation, as the Modules page does (fails when the dialog gets the raw error of the store's route)", async () => {
  authFetch.mockImplementation((url) =>
    url === "/dms/store/install"
      ? Promise.reject(new Error("409"))
      : Promise.resolve(listing({})),
  );
  const installer = mountInstaller();

  const refused = installer.install("saas");

  await expect(refused).rejects.toBeInstanceOf(ConfirmActionError);
});

it("says the store could not be read when its listing fails, instead of a click that does nothing (fails when an unreadable listing leaves the button silent)", async () => {
  authFetch.mockRejectedValue(new Error("down"));
  const installer = mountInstaller();

  await installer.install("saas");

  expect(confirm).not.toHaveBeenCalled();
  expect(presentError).toHaveBeenCalledWith(expect.any(Error), {
    fallbackKey: "modules.store.load_error",
  });
});
