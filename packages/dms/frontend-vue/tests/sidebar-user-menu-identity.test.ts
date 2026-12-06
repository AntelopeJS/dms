// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  computed,
  createApp,
  defineComponent,
  h,
  nextTick,
  reactive,
  ref,
  watch,
  type App,
  type Ref,
} from "vue";
import { sharedDmsState, type StateValue } from "./state-stub";
import SidebarUserMenu from "../layers/dms-layout/app/entries/components/layout/SidebarUserMenu";
import type { User } from "../layers/dms-core/app/types/user";
import {
  ACCOUNT_MENU_ENTRIES,
  SETTINGS_ROUTE,
} from "../layers/dms-layout/app/utils/account-menu";
import { defined } from "./helpers/defined";
import { previewPreferences } from "../layers/dms-ui/app/entries/composables/block-preview/previewNavigation";

interface MenuItemStub {
  to?: string;
  label?: string;
  checked?: boolean;
  disabled?: boolean;
  onSelect?: () => void;
  children?: MenuItemStub[];
}

const FIRST_KEY = "avatars/first";
const SECOND_KEY = "avatars/second";
const READ_URLS = {
  [FIRST_KEY]: "https://files.test/first.png",
  [SECOND_KEY]: "https://files.test/second.png",
};

const user = ref<Partial<User> | null>(null);
const route = reactive({ path: "/", query: {} });
const resolved = ref<Record<string, string>>({});
const states = new Map<string, Ref<StateValue>>();
let menuItems: MenuItemStub[][] = [];
const storedColorMode = ref("system");
const changeLanguage = vi.fn();
let app: App;
let host: HTMLDivElement;

function installRuntime(): void {
  Object.entries({ computed, ref, watch }).forEach(([key, value]) =>
    vi.stubGlobal(key, value),
  );
  vi.stubGlobal("useI18n", () => ({
    t: (key: string) => key,
    locale: ref("en-GB"),
  }));
  vi.stubGlobal("useDmsRoute", () => route);
  vi.stubGlobal("SETTINGS_ROUTE", SETTINGS_ROUTE);
  vi.stubGlobal("useCurrentUser", () => ({ user, refresh: vi.fn() }));
  vi.stubGlobal("useLogout", () => ({ logout: vi.fn() }));
  vi.stubGlobal("useColorModePreference", () => storedColorMode);
  vi.stubGlobal("useUniqueLocales", () => ({
    uniqueLocales: ref([{ code: "fr-FR", name: "Français" }]),
  }));
  vi.stubGlobal("useUserLanguage", () => ({ changeLanguage }));
  vi.stubGlobal("ACCOUNT_MENU_ENTRIES", ACCOUNT_MENU_ENTRIES);
  vi.stubGlobal("useDmsCookie", () => ref(false));
  vi.stubGlobal("useDmsState", sharedDmsState(states));
  vi.stubGlobal("useFileReadUrls", () => ({
    getUrl: (key: string) =>
      Object.hasOwn(resolved.value, key) ? resolved.value[key] : undefined,
    resolve: async (key: keyof typeof READ_URLS) => {
      resolved.value = { ...resolved.value, [key]: READ_URLS[key] };
    },
  }));
}

function mount(props: { preview?: boolean } = {}): void {
  app = createApp(SidebarUserMenu, props);
  app.component(
    "UDropdownMenu",
    defineComponent({
      props: {
        items: { type: Array<MenuItemStub[]>, required: true },
      },
      setup:
        (props, { slots }) =>
        () => {
          menuItems = props.items;
          return h("div", [slots.default?.(), slots["content-top"]?.()]);
        },
    }),
  );
  app.component(
    "UAvatar",
    defineComponent({
      props: { src: String, alt: String },
      setup: (props) => () =>
        h("span", { "data-avatar": props.src ?? "", "data-alt": props.alt }),
    }),
  );
  app.component("UIcon", defineComponent({ render: () => null }));
  app.mount(host);
}

const avatarSources = (): string[] =>
  [...host.querySelectorAll("[data-avatar]")].map(
    (element) => element.getAttribute("data-avatar") ?? "",
  );

beforeEach(() => {
  installRuntime();
  resolved.value = {};
  route.path = "/";
  states.clear();
  menuItems = [];
  storedColorMode.value = "system";
  changeLanguage.mockClear();
  previewPreferences.value = undefined;
  host = document.createElement("div");
});
afterEach(() => {
  app?.unmount();
  previewPreferences.value = undefined;
  vi.unstubAllGlobals();
});

/** The entry labelled `label` of the submenu labelled `menu`. */
function choice(menu: string, label: string): MenuItemStub {
  const parent = defined(menuItems.flat().find((item) => item.label === menu));
  return defined(parent.children?.find((item) => item.label === label));
}

it("shows the saved picture and follows a refreshed session user", async () => {
  user.value = {
    name: "Ada",
    email: "ada@example.test",
    avatar: { key: FIRST_KEY },
  };
  mount();
  await nextTick();
  expect(avatarSources()).toEqual([READ_URLS[FIRST_KEY], READ_URLS[FIRST_KEY]]);

  user.value = {
    name: "Ada Lovelace",
    email: "ada.lovelace@example.test",
    avatar: { key: SECOND_KEY },
  };
  await nextTick();
  await nextTick();
  expect(avatarSources()).toEqual([
    READ_URLS[SECOND_KEY],
    READ_URLS[SECOND_KEY],
  ]);
  expect(host.textContent).toContain("Ada Lovelace");
  expect(host.textContent).toContain("ada.lovelace@example.test");
});

it("falls back to initials without a picture", async () => {
  user.value = { name: "Ada", email: "ada@example.test", avatar: null };
  mount();
  await nextTick();
  expect(avatarSources()).toEqual(["", ""]);
});

it.each([
  ["/settings", true],
  ["/settings/workspace/roles", true],
  ["/settings-archive", false],
  ["/", false],
])("draws the trigger active on %s: %s", async (path, isActive) => {
  user.value = { name: "Ada", email: "ada@example.test", avatar: null };
  route.path = path;
  mount();
  await nextTick();
  const trigger = defined(host.querySelector("button"));
  expect(trigger.hasAttribute("data-active")).toBe(isActive);
  expect(trigger.classList.contains("bg-elevated")).toBe(isActive);
});

it.each(ACCOUNT_MENU_ENTRIES.map((entry) => [entry.to]))(
  "closes the phone drawer when %s is chosen",
  async (to) => {
    user.value = { name: "Ada", email: "ada@example.test", avatar: null };
    mount();
    await nextTick();
    const drawerOpen = defined(states.get("dms-sidebar-open"));
    drawerOpen.value = true;

    defined(
      defined(menuItems.flat().find((item) => item.to === to)).onSelect,
    )();

    expect(drawerOpen.value).toBe(false);
  },
);

describe("the theme and language of a mockup's user menu", () => {
  it("change the preview alone and write none of the user's settings (fails when a pick in a mockup stores the color mode or the profile's language)", async () => {
    const preview = {
      colorMode: ref<"light" | "dark" | "system">("light"),
      setColorMode: vi.fn(),
      setLocale: vi.fn(),
    };
    previewPreferences.value = preview;
    user.value = { name: "Ada", email: "ada@example.test", avatar: null };
    mount();
    await nextTick();

    expect(
      choice(
        "page.settings.appearance.theme_title",
        "page.settings.appearance.light",
      ).checked,
    ).toBe(true);
    defined(
      choice(
        "page.settings.appearance.theme_title",
        "page.settings.appearance.dark",
      ).onSelect,
    )();
    defined(choice("page.settings.overview.language", "Français").onSelect)();

    expect(preview.setColorMode).toHaveBeenCalledWith("dark");
    expect(preview.setLocale).toHaveBeenCalledWith("fr-FR");
    expect(storedColorMode.value).toBe("system");
    expect(changeLanguage).not.toHaveBeenCalled();
  });

  it("act in a mockup's frame and change the frame alone (fails when the frame's menu draws them inert, or a pick there reaches the user's settings)", async () => {
    const preview = {
      colorMode: ref<"light" | "dark" | "system">("light"),
      setColorMode: vi.fn(),
      setLocale: vi.fn(),
    };
    previewPreferences.value = preview;
    user.value = { name: "Ada", email: "ada@example.test", avatar: null };
    mount({ preview: true });
    await nextTick();

    const theme = defined(
      menuItems
        .flat()
        .find((item) => item.label === "page.settings.appearance.theme_title"),
    );
    const language = defined(
      menuItems
        .flat()
        .find((item) => item.label === "page.settings.overview.language"),
    );
    expect(theme.disabled).toBeUndefined();
    expect(language.disabled).toBeUndefined();
    defined(
      choice(
        "page.settings.appearance.theme_title",
        "page.settings.appearance.dark",
      ).onSelect,
    )();
    defined(choice("page.settings.overview.language", "Français").onSelect)();

    expect(preview.setColorMode).toHaveBeenCalledWith("dark");
    expect(preview.setLocale).toHaveBeenCalledWith("fr-FR");
    expect(storedColorMode.value).toBe("system");
    expect(changeLanguage).not.toHaveBeenCalled();

    previewPreferences.value = undefined;
    await nextTick();
    defined(choice("page.settings.overview.language", "Français").onSelect)();
    expect(changeLanguage).not.toHaveBeenCalled();
  });

  it("store the user's settings outside a mockup (fails when the dashboard's own menu stops saving them)", async () => {
    user.value = { name: "Ada", email: "ada@example.test", avatar: null };
    mount();
    await nextTick();

    defined(
      choice(
        "page.settings.appearance.theme_title",
        "page.settings.appearance.dark",
      ).onSelect,
    )();
    defined(choice("page.settings.overview.language", "Français").onSelect)();

    expect(storedColorMode.value).toBe("dark");
    expect(changeLanguage).toHaveBeenCalledWith("fr-FR");
  });
});
