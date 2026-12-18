// @vitest-environment jsdom
import { createHead } from "@unhead/vue/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  computed,
  createApp,
  defineComponent,
  h,
  nextTick,
  ref,
  type App,
  type Component,
  type Ref,
} from "vue";
import GithubStarPrompt from "../layers/dms-layout/app/entries/components/layout/GithubStarPrompt";
import EmptyLayout from "../layers/dms-layout/app/custom-layouts/EmptyLayout.vue";
import DefaultLayout from "../layers/dms-layout/app/custom-layouts/DefaultLayout.vue";
import {
  installShellRuntime,
  registerShellUi,
} from "./helpers/live-shell-runtime";
import SaveBar from "../layers/dms-ui/app/components/save-bar/SaveBar.vue";
import {
  GITHUB_STAR_PROMPT_DELAY_MS,
  GITHUB_STAR_PROMPT_KEYS,
  GITHUB_STAR_PROMPT_SNOOZE_MS,
  GITHUB_STAR_PROMPT_TICK_MS,
} from "../layers/dms-layout/app/entries/composables/general/useGithubStarPrompt";
import { GITHUB_REPOSITORY_URL } from "../layers/dms-layout/app/entries/utils/github-repository";
import { useSidePanel } from "../layers/dms-ui/app/composables/useSidePanel";
import type { useDmsCookie } from "#dms/frontend-module";
import { stubDmsState } from "./helpers/dms-state-stub";
import { registerSidePanel } from "../layers/dms-ui/app/composables/useAppSidePanels";
import { defined } from "./helpers/defined";

const MINUTE_MS = 60 * 1000;
const HOUR_MS = 60 * MINUTE_MS;

let storage: Map<string, string>;
let user: Ref<object | null>;
let toasts: Ref<object[]>;
let disposeRuntime: () => void;
let isSidePanelOpen: Ref<boolean>;
let visibility: DocumentVisibilityState;
let app: App | undefined;
let host: HTMLDivElement;

const ButtonStub = defineComponent({
  inheritAttrs: false,
  props: { label: { type: String, default: undefined } },
  emits: ["click"],
  setup:
    (props, { attrs, emit }) =>
    () =>
      h(
        "button",
        {
          type: "button",
          "data-action": attrs["data-action"],
          "aria-label": attrs["aria-label"],
          onClick: () => emit("click"),
        },
        props.label,
      ),
});

const memoryStorage = {
  getItem: (key: string) => storage.get(key) ?? null,
  setItem: (key: string, value: string) => void storage.set(key, value),
  removeItem: (key: string) => void storage.delete(key),
};

const throwingStorage = {
  getItem: () => {
    throw new Error("SecurityError");
  },
  setItem: () => {
    throw new Error("QuotaExceededError");
  },
};

async function mount(component: Component = GithubStarPrompt): Promise<void> {
  host = document.createElement("div");
  document.body.append(host);
  app = createApp(component);
  registerShellUi(app);
  app.use(createHead());
  app.component("UDashboardGroup", (_, { slots }) =>
    h("div", slots.default?.()),
  );
  app.component("UDashboardPanel", (_, { slots }) =>
    h("main", [slots.header?.(), slots.body?.(), slots.footer?.()]),
  );
  app.component("UContainer", (_, { slots }) => h("div", slots.default?.()));
  app.component("UButton", ButtonStub);
  app.component("UIcon", { render: () => null });
  app.component("DmsIconWell", { render: () => null });
  app.component("DmsAppLogo", { render: () => null });
  app.mount(host);
  await nextTick();
}

function prompt(): HTMLElement | null {
  return host.querySelector('[role="dialog"]');
}

async function click(action: string): Promise<void> {
  defined(
    host.querySelector<HTMLButtonElement>(`[data-action="${action}"]`),
  ).click();
  await nextTick();
}

async function advance(ms: number): Promise<void> {
  vi.advanceTimersByTime(ms);
  await nextTick();
}

async function setVisibility(state: DocumentVisibilityState): Promise<void> {
  visibility = state;
  document.dispatchEvent(new Event("visibilitychange"));
  await nextTick();
}

async function flushObserver(): Promise<void> {
  await Promise.resolve();
  await nextTick();
}

function seedActiveTime(ms: number): void {
  storage.set(GITHUB_STAR_PROMPT_KEYS.activeMs, String(ms));
}

beforeEach(async () => {
  disposeRuntime = await installShellRuntime();
  vi.useFakeTimers();
  vi.stubEnv("DEV", true);
  storage = new Map();
  user = ref({ email: "user@example.com" });
  toasts = ref([]);
  visibility = "visible";
  vi.spyOn(document, "visibilityState", "get").mockImplementation(
    () => visibility,
  );
  vi.stubGlobal("localStorage", memoryStorage);
  vi.stubGlobal("computed", computed);
  vi.stubGlobal("ref", ref);
  vi.stubGlobal("useI18n", () => ({ t: (key: string) => key }));
  vi.stubGlobal("useCurrentUser", () => ({ user }));
  const state = new Map<string, Ref<unknown>>();
  stubDmsState(state);
  vi.stubGlobal(
    "useDmsCookie",
    (key: string, options: Parameters<typeof useDmsCookie>[1]) => {
      if (!state.has(key)) state.set(key, ref(options?.default?.()));
      return state.get(key);
    },
  );
  vi.stubGlobal("useDmsUserSession", () => ({
    loggedIn: computed(() => !!user.value),
  }));
  vi.stubGlobal("useUserLanguage", () => ({ changeLanguage: vi.fn() }));
  vi.stubGlobal("useUniqueLocales", () => ({ uniqueLocales: ref([]) }));
  vi.stubGlobal("useFooterLinks", () => ({ links: ref([]) }));
  vi.stubGlobal("useTranslation", () => ({ processI18n: String }));
  vi.stubGlobal("useDmsAppConfig", () => ({
    branding: { footer: { localeSwitcher: false } },
    ui: { icons: {} },
  }));
  registerSidePanel({ id: "panel", component: "ExamplePanel" });
  const panel = useSidePanel("panel");
  panel.close();
  isSidePanelOpen = computed({
    get: () => panel.isOpen.value,
    set: (open) => (open ? panel.open() : panel.close()),
  });
  vi.stubGlobal("useToast", () => ({ toasts }));
  vi.stubGlobal("useColorModePreference", () => ref("system"));
  vi.stubGlobal("useForcedColorMode", () => ref(undefined));
  vi.stubGlobal("useForcedColorModeReason", () => ref(undefined));
  vi.stubGlobal("open", vi.fn());
});

afterEach(() => {
  app?.unmount();
  app = undefined;
  disposeRuntime();
  host?.remove();
  document.body.replaceChildren();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("GithubStarPrompt", () => {
  registerStarPromptTimingTests();
  registerStarPromptObstructionTests();
  registerStarPromptEligibilityTests();
});

function registerStarPromptTimingTests() {
  it("stays hidden before 15 minutes of use", async () => {
    await mount();
    await advance(GITHUB_STAR_PROMPT_DELAY_MS - GITHUB_STAR_PROMPT_TICK_MS);

    expect(prompt()).toBeNull();
    expect(Number(storage.get(GITHUB_STAR_PROMPT_KEYS.activeMs))).toBe(
      GITHUB_STAR_PROMPT_DELAY_MS - GITHUB_STAR_PROMPT_TICK_MS,
    );
  });

  it("shows in dev mode after 15 minutes of visible time, added up across sessions", async () => {
    seedActiveTime(10 * MINUTE_MS);
    await mount();
    await advance(4 * MINUTE_MS);
    expect(prompt()).toBeNull();

    await advance(MINUTE_MS);

    expect(prompt()).not.toBeNull();
    expect(defined(prompt()).getAttribute("aria-labelledby")).toBeTruthy();
  });

  it("does not count the time the tab is hidden", async () => {
    seedActiveTime(14 * MINUTE_MS);
    await mount();
    await setVisibility("hidden");
    await advance(HOUR_MS);
    expect(prompt()).toBeNull();

    await setVisibility("visible");
    await advance(MINUTE_MS);

    expect(prompt()).not.toBeNull();
  });

  it("hides on Later and shows again 48 hours after", async () => {
    seedActiveTime(GITHUB_STAR_PROMPT_DELAY_MS);
    await mount();
    expect(prompt()).not.toBeNull();

    await click("later");

    expect(prompt()).toBeNull();
    expect(Number(storage.get(GITHUB_STAR_PROMPT_KEYS.snoozedUntil))).toBe(
      Date.now() + GITHUB_STAR_PROMPT_SNOOZE_MS,
    );
    await advance(GITHUB_STAR_PROMPT_SNOOZE_MS - HOUR_MS);
    expect(prompt()).toBeNull();

    await advance(HOUR_MS);
    expect(prompt()).not.toBeNull();
  });

  it("opens the repository on star, and never shows again", async () => {
    seedActiveTime(GITHUB_STAR_PROMPT_DELAY_MS);
    await mount();

    await click("star");

    expect(window.open).toHaveBeenCalledWith(
      GITHUB_REPOSITORY_URL,
      "_blank",
      "noopener,noreferrer",
    );
    expect(prompt()).toBeNull();
    expect(storage.get(GITHUB_STAR_PROMPT_KEYS.dismissed)).toBe("1");

    defined(app).unmount();
    host.remove();
    await mount();
    await advance(GITHUB_STAR_PROMPT_SNOOZE_MS);
    expect(prompt()).toBeNull();
  });

  it("treats the close button as never show again", async () => {
    seedActiveTime(GITHUB_STAR_PROMPT_DELAY_MS);
    await mount();

    await click("close");

    expect(prompt()).toBeNull();
    expect(storage.get(GITHUB_STAR_PROMPT_KEYS.dismissed)).toBe("1");
    expect(window.open).not.toHaveBeenCalled();
  });

  it("follows a choice made in another tab", async () => {
    seedActiveTime(GITHUB_STAR_PROMPT_DELAY_MS);
    await mount();

    storage.set(GITHUB_STAR_PROMPT_KEYS.dismissed, "1");
    await advance(GITHUB_STAR_PROMPT_TICK_MS);

    expect(prompt()).toBeNull();
  });

  it("does not crash when storage throws", async () => {
    vi.stubGlobal("localStorage", throwingStorage);
    await mount();
    await advance(GITHUB_STAR_PROMPT_DELAY_MS - GITHUB_STAR_PROMPT_TICK_MS);
    expect(prompt()).toBeNull();
    await advance(GITHUB_STAR_PROMPT_TICK_MS);
    expect(prompt()).not.toBeNull();

    await click("later");
    await advance(GITHUB_STAR_PROMPT_TICK_MS);
    expect(prompt()).toBeNull();

    await advance(GITHUB_STAR_PROMPT_SNOOZE_MS);
    await click("close");
    await advance(GITHUB_STAR_PROMPT_SNOOZE_MS);
    expect(prompt()).toBeNull();
  });
}

function registerStarPromptObstructionTests() {
  it("steps aside while a toast is up", async () => {
    seedActiveTime(GITHUB_STAR_PROMPT_DELAY_MS);
    toasts.value = [{ id: 1 }];
    await mount();
    expect(prompt()).toBeNull();

    toasts.value = [];
    await nextTick();
    expect(prompt()).not.toBeNull();
  });

  it("steps aside while a floating save bar is shown", async () => {
    seedActiveTime(GITHUB_STAR_PROMPT_DELAY_MS);
    vi.stubGlobal("useTranslation", () => ({
      processI18n: (text: string) => text,
    }));
    const dirty = ref(false);
    const variant = ref<"floating" | "band">("floating");
    await mount(
      defineComponent({
        setup: () => () => [
          h(GithubStarPrompt),
          h(SaveBar, { dirty: dirty.value, variant: variant.value }),
        ],
      }),
    );

    expect(prompt()).not.toBeNull();

    dirty.value = true;
    await nextTick();
    expect(prompt()).toBeNull();

    variant.value = "band";
    await nextTick();
    expect(prompt()).not.toBeNull();

    variant.value = "floating";
    await nextTick();
    expect(prompt()).toBeNull();

    dirty.value = false;
    await nextTick();
    expect(prompt()).not.toBeNull();
  });

  it("steps aside while the phone sidebar is open", async () => {
    seedActiveTime(GITHUB_STAR_PROMPT_DELAY_MS);
    await mount(DefaultLayout);
    expect(prompt()).not.toBeNull();
    defined(
      host.querySelector<HTMLButtonElement>(
        '[aria-label="header.open_sidebar"]',
      ),
    ).click();
    await nextTick();
    expect(prompt()).toBeNull();

    defined(app).unmount();
    host.remove();
    await mount(DefaultLayout);
    expect(prompt()).toBeNull();

    defined(
      host.querySelector<HTMLButtonElement>(
        '[aria-label="header.close_sidebar"]',
      ),
    ).click();
    await nextTick();
    expect(prompt()).not.toBeNull();

    defined(
      host.querySelector<HTMLButtonElement>(
        '[aria-label="header.open_sidebar"]',
      ),
    ).click();
    await nextTick();
    expect(prompt()).toBeNull();
  });

  it("steps aside while a side panel is open", async () => {
    seedActiveTime(GITHUB_STAR_PROMPT_DELAY_MS);
    isSidePanelOpen.value = true;
    await mount();
    expect(prompt()).toBeNull();

    isSidePanelOpen.value = false;
    await nextTick();
    expect(prompt()).not.toBeNull();
  });

  it("steps aside while a drawer or a modal is open", async () => {
    seedActiveTime(GITHUB_STAR_PROMPT_DELAY_MS);
    const drawer = document.createElement("div");
    drawer.setAttribute("role", "dialog");
    drawer.setAttribute("data-dismissable-layer", "");
    drawer.dataset.state = "open";
    document.body.append(drawer);
    await mount();
    expect(prompt()).toBeNull();

    drawer.dataset.state = "closed";
    await flushObserver();
    expect(prompt()).not.toBeNull();

    drawer.dataset.state = "open";
    await flushObserver();
    expect(prompt()).toBeNull();

    drawer.remove();
    await flushObserver();
    expect(prompt()).not.toBeNull();
  });

  it("stays up while a popover is open", async () => {
    seedActiveTime(GITHUB_STAR_PROMPT_DELAY_MS);
    const wrapper = document.createElement("div");
    wrapper.setAttribute("data-reka-popper-content-wrapper", "");
    const popover = document.createElement("div");
    popover.setAttribute("role", "dialog");
    popover.setAttribute("data-dismissable-layer", "");
    popover.dataset.state = "open";
    wrapper.append(popover);
    document.body.append(wrapper);
    await mount();

    expect(prompt()).not.toBeNull();
  });
}

function registerStarPromptEligibilityTests() {
  it("renders nothing without a signed-in user", async () => {
    seedActiveTime(GITHUB_STAR_PROMPT_DELAY_MS);
    user.value = null;
    await mount();

    expect(prompt()).toBeNull();
  });

  it("is not part of the auth pages' layout", async () => {
    seedActiveTime(GITHUB_STAR_PROMPT_DELAY_MS);
    await mount(EmptyLayout);

    expect(prompt()).toBeNull();
  });

  it("never shows outside dev mode, nor counts or stores anything", async () => {
    vi.stubEnv("DEV", false);
    const setItem = vi.spyOn(memoryStorage, "setItem");
    await mount();
    await advance(GITHUB_STAR_PROMPT_DELAY_MS);
    seedActiveTime(GITHUB_STAR_PROMPT_DELAY_MS);
    await advance(GITHUB_STAR_PROMPT_TICK_MS);

    expect(prompt()).toBeNull();
    expect(setItem).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });
}
