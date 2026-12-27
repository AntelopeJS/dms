// @vitest-environment jsdom
import {
  computed,
  createApp,
  defineComponent,
  h,
  nextTick,
  onMounted,
  ref,
  type App,
} from "vue";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import NotificationPreferencesForm from "../layers/dms-layout/app/entries/components/pages/settings/notification/NotificationPreferencesForm";
import { NOTIFICATION_GROUP_STORAGE_PREFIX } from "../layers/dms-layout/app/entries/composables/notification/useNotificationGroupsOpen";
import {
  browserRuntime,
  stubApiData,
  type ApiAnswer,
} from "./helpers/api-data-runtime";
import { defined } from "./helpers/defined";
import { installAuthSettingsRuntime } from "./helpers/auth-settings-runtime";

const PREFERENCES_URL = "/dms/pages/settings/user/notifications/preferences";
const category = { id: "work", labelKey: "Work", icon: "i-ph-briefcase" };

function catalog(emailChannel: boolean, stored: Record<string, boolean> = {}) {
  return vi.fn(async (url: string): Promise<ApiAnswer> => {
    if (url.endsWith("/categories")) {
      return {
        categories: [category],
        emailChannel,
        subjects: [
          {
            id: "assigned",
            category,
            labelKey: "Assigned",
            email: emailChannel ? { defaultOn: false } : undefined,
          },
          {
            id: "digest",
            category,
            labelKey: "Digest",
            email: emailChannel ? { defaultOn: true } : undefined,
          },
          { id: "mentions", category, labelKey: "Mentions" },
        ],
      };
    }
    return url === PREFERENCES_URL ? stored : {};
  });
}

let app: App | undefined;
const isPageShown = ref(true);

async function mount(authFetch: ReturnType<typeof catalog>) {
  stubApiData(authFetch);
  localStorage.setItem(`${NOTIFICATION_GROUP_STORAGE_PREFIX}work`, "open");
  app = createApp(
    defineComponent({
      setup: () => () =>
        isPageShown.value ? h(NotificationPreferencesForm) : h("aside"),
    }),
  );
  browserRuntime(app);
  const passThrough = defineComponent({
    setup:
      (_props, { slots }) =>
      () =>
        h("div", [slots.default?.(), slots.footer?.()]),
  });
  for (const [name, stub] of Object.entries({
    DmsSectionPanel: passThrough,
    DmsEmptyState: passThrough,
    DmsIconWell: defineComponent({ render: () => h("span") }),
    UBadge: defineComponent({
      props: { label: String },
      setup: (props) => () => h("span", { "data-badge": "" }, props.label),
    }),
    UIcon: defineComponent({ render: () => h("span") }),
    UButton: defineComponent({ render: () => h("button") }),
    USwitch: defineComponent({
      props: { modelValue: Boolean, disabled: Boolean },
      emits: ["update:modelValue"],
      setup:
        (props, { emit, attrs }) =>
        () =>
          h("button", {
            ...attrs,
            type: "button",
            role: "switch",
            disabled: props.disabled,
            "aria-checked": String(props.modelValue),
            onClick: () => emit("update:modelValue", !props.modelValue),
          }),
    }),
    UCollapsible: defineComponent({
      props: { open: Boolean },
      setup:
        (props, { slots }) =>
        () =>
          h("div", props.open ? slots.content?.() : []),
    }),
  })) {
    app.component(name, stub);
  }
  const container = document.createElement("div");
  document.body.append(container);
  app.mount(container);
  await vi.waitFor(() => expect(rowOf(container, "Assigned")).toBeTruthy());
  return container;
}

const rowOf = (container: HTMLElement, label: string) =>
  [
    ...container.querySelectorAll<HTMLElement>(
      '[role="rowgroup"] [role="row"]',
    ),
  ].find((row) =>
    row.querySelector('[role="rowheader"]')?.textContent?.includes(label),
  );

const appSwitchOf = (container: HTMLElement, label: string) =>
  rowOf(container, label)?.querySelector<HTMLButtonElement>(
    '[role="switch"]:not([data-channel])',
  ) ?? null;

const emailSwitchOf = (container: HTMLElement, label: string) =>
  rowOf(container, label)?.querySelector<HTMLButtonElement>(
    '[data-channel="email"]',
  ) ?? null;

beforeEach(() => {
  installAuthSettingsRuntime();
  localStorage.clear();
  isPageShown.value = true;
  vi.stubGlobal("computed", computed);
  vi.stubGlobal("ref", ref);
  vi.stubGlobal("onMounted", onMounted);
  vi.stubGlobal("useI18n", () => ({ t: (key: string) => key }));
});

afterEach(() => {
  app?.unmount();
  app = undefined;
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

const columnHeaders = (container: HTMLElement) =>
  [...container.querySelectorAll('[role="columnheader"]')].map(
    (header) => header.textContent?.trim() ?? "",
  );

const cellsOf = (container: HTMLElement, label: string) =>
  [...(rowOf(container, label)?.querySelectorAll('[role="cell"]') ?? [])].map(
    (cell) => cell.textContent?.trim() ?? "",
  );

describe("notification preferences e-mail column", () => {
  it("leaves the e-mail column out without a registered channel, and says so once in the footer (fails when each row reads a dash under a Soon badge)", async () => {
    const container = await mount(catalog(false));

    expect(columnHeaders(container)).not.toContain(
      "page.settings.notifications.column_email",
    );
    expect(container.querySelector("[data-badge]")).toBeNull();
    expect(emailSwitchOf(container, "Assigned")).toBeNull();
    expect(cellsOf(container, "Mentions")).not.toContain("—");
    expect(container.textContent).toContain(
      "page.settings.notifications.email_hint",
    );
  });

  it("draws a switch for each subject offering e-mail, on its default (fails when the default of the offer is ignored)", async () => {
    const container = await mount(catalog(true));

    expect(columnHeaders(container)).toContain(
      "page.settings.notifications.column_email",
    );
    expect(
      emailSwitchOf(container, "Assigned")?.getAttribute("aria-checked"),
    ).toBe("false");
    expect(
      emailSwitchOf(container, "Digest")?.getAttribute("aria-checked"),
    ).toBe("true");
    expect(emailSwitchOf(container, "Mentions")).toBeNull();
    expect(cellsOf(container, "Mentions")).toContain("—");
    expect(container.querySelector("[data-badge]")).toBeNull();
    expect(container.textContent).toContain(
      "page.settings.notifications.email_hint_active",
    );
  });

  it("saves the e-mail switch under its own key (fails when it changes the in-app preference)", async () => {
    const authFetch = catalog(true);
    const container = await mount(authFetch);

    emailSwitchOf(container, "Assigned")?.click();

    await vi.waitFor(() =>
      expect(authFetch).toHaveBeenCalledWith(PREFERENCES_URL, {
        method: "PATCH",
        body: { "work:assigned@email": true },
      }),
    );
  });

  it("disables the e-mail switch of a subject off in the app (fails when e-mail looks on for a notification never sent)", async () => {
    const container = await mount(catalog(true, { "work:digest": false }));

    expect(emailSwitchOf(container, "Digest")?.disabled).toBe(true);
    expect(
      emailSwitchOf(container, "Digest")?.getAttribute("aria-checked"),
    ).toBe("false");
    expect(emailSwitchOf(container, "Assigned")?.disabled).toBe(false);
  });
});

it("keeps a switch changed while a return to the page reads the preferences again (fails when the older answer replaces it)", async () => {
  const authFetch = catalog(true);
  const container = await mount(authFetch);
  isPageShown.value = false;
  await nextTick();

  let answer: (stored: ApiAnswer) => void = () => {};
  const answerNow = defined(authFetch.getMockImplementation());
  authFetch.mockImplementation((url) =>
    url === PREFERENCES_URL
      ? new Promise((done) => (answer = done))
      : answerNow(url),
  );
  isPageShown.value = true;
  await nextTick();
  authFetch.mockImplementation(answerNow);
  appSwitchOf(container, "Assigned")?.click();
  await nextTick();

  answer({ "work:mentions": false });
  const isOn = (label: string) =>
    appSwitchOf(container, label)?.getAttribute("aria-checked");
  await vi.waitFor(() => expect(isOn("Mentions")).toBe("false"));
  expect(isOn("Assigned")).toBe("false");
});
