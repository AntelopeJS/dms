// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { type App, createApp, defineComponent, h, nextTick } from "vue";
import { defined } from "./helpers/defined";

const API = "/dms/pages/settings/workspace/ai-exclusions";

const CANDIDATES = {
  pages: [
    {
      path: "/customers",
      title: "$page.customers",
      tables: [
        { id: "content", title: "$page.customers", route: "/api/customers" },
      ],
    },
    {
      path: "/orders",
      title: "Orders",
      tables: [
        { id: "content", title: "Orders", position: 1, route: "/api/orders" },
        { id: "content.done", title: "Done orders", route: "/api/done" },
      ],
    },
    {
      path: "/invoices",
      title: "Invoices",
      tables: [{ id: "content", title: "Invoices", route: "/api/invoices" }],
    },
  ],
  routes: [
    {
      route: "/api/customers",
      fields: [
        {
          field: "name",
          header: "$col.name",
          isExcluded: false,
          isHiddenInCode: false,
          isShown: true,
        },
        {
          field: "email",
          header: "Email",
          isExcluded: true,
          isHiddenInCode: false,
          isShown: true,
        },
        {
          field: "iban",
          header: "IBAN",
          isExcluded: false,
          isHiddenInCode: true,
          isShown: true,
        },
        {
          field: "fax",
          header: "fax",
          isExcluded: true,
          isHiddenInCode: false,
          isShown: false,
        },
      ],
    },
    {
      route: "/api/invoices",
      fields: [
        {
          field: "total",
          header: "Total",
          isExcluded: false,
          isHiddenInCode: false,
          isShown: true,
        },
      ],
    },
  ],
};

const authFetch = vi.fn();
const presentError = vi.fn();
const onSuccessCallback = vi.fn();
let app: App | undefined;
let host: HTMLDivElement;

/** A choice of a select menu, as the editor passes it. */
interface SelectItem {
  label: string;
  value: string;
}

const SelectMenu = defineComponent(
  (
    props: { modelValue?: string; items: SelectItem[] },
    { emit }: { emit: (event: "update:modelValue", value: string) => void },
  ) =>
    () =>
      h(
        "select",
        {
          "data-select": "",
          value: props.modelValue ?? "",
          onChange: (event: Event) => {
            if (event.target instanceof HTMLSelectElement) {
              emit("update:modelValue", event.target.value);
            }
          },
        },
        [
          h("option", { value: "" }),
          ...props.items.map((item) =>
            h("option", { value: item.value }, item.label),
          ),
        ],
      ),
  { props: { modelValue: String, items: Array }, emits: ["update:modelValue"] },
);

function stubComponents(target: App): void {
  target.component("USelectMenu", SelectMenu);
  target.component(
    "UButton",
    defineComponent({
      props: { disabled: Boolean, label: { type: String, default: "" } },
      emits: ["click"],
      setup:
        (props, { emit }) =>
        () =>
          h(
            "button",
            {
              "data-save": "",
              disabled: props.disabled,
              onClick: () => emit("click"),
            },
            props.label,
          ),
    }),
  );
  target.component(
    "UBadge",
    defineComponent({
      props: { label: { type: String, default: "" } },
      setup: (props) => () => h("span", { "data-badge": "" }, props.label),
    }),
  );
  target.component(
    "UAlert",
    defineComponent({
      props: { title: { type: String, default: "" } },
      setup: (props) => () => h("div", { role: "alert" }, props.title),
    }),
  );
  target.component(
    "UFormField",
    defineComponent({
      setup:
        (_, { slots }) =>
        () =>
          h("div", slots.default?.()),
    }),
  );
  target.component("UIcon", defineComponent({ setup: () => () => h("i") }));
}

async function flush(): Promise<void> {
  for (let tick = 0; tick < 8; tick++) await nextTick();
  await new Promise((resolve) => setTimeout(resolve, 0));
}

async function mountEditor(rowData?: { route: string }): Promise<void> {
  const { default: Editor } =
    await import("../layers/dms-layout/app/entries/components/pages/settings/ai-exclusions/AiExclusionEditor");
  app = createApp({ render: () => h(Editor, { rowData, onSuccessCallback }) });
  stubComponents(app);
  app.mount(host);
  await flush();
}

const selects = () => [
  ...host.querySelectorAll<HTMLSelectElement>("select[data-select]"),
];
const optionsOf = (select: HTMLSelectElement | undefined) =>
  [...(select?.options ?? [])]
    .map((option) => option.textContent)
    .filter(Boolean);
const field = (name: string) =>
  defined(
    host.querySelector<HTMLButtonElement>(
      `[role="checkbox"][data-field="${name}"]`,
    ),
  );
const isChecked = (name: string) =>
  field(name).getAttribute("aria-checked") === "true";
const saveButton = () =>
  defined(host.querySelector<HTMLButtonElement>("button[data-save]"));
const badges = () =>
  [...host.querySelectorAll("[data-badge]")].map((badge) => badge.textContent);

async function pick(index: number, value: string): Promise<void> {
  const select = defined(selects()[index]);
  select.value = value;
  select.dispatchEvent(new Event("change"));
  await flush();
}

async function click(element: HTMLElement): Promise<void> {
  element.click();
  await flush();
}

beforeEach(() => {
  authFetch.mockReset();
  presentError.mockReset();
  onSuccessCallback.mockReset();
  authFetch.mockImplementation((url: string) =>
    Promise.resolve(url.endsWith("/candidates") ? CANDIDATES : {}),
  );
  vi.stubGlobal("useI18n", () => ({ t: (key: string) => key }));
  vi.stubGlobal("useTranslation", () => ({
    processI18n: (text: string) =>
      text.startsWith("$") ? `tr(${text.slice(1)})` : text,
  }));
  vi.stubGlobal("useAuthFetch", () => ({ $authFetch: authFetch }));
  vi.stubGlobal("useApiErrorPresenter", () => ({ presentError }));
  host = document.createElement("div");
  document.body.append(host);
});

afterEach(() => {
  app?.unmount();
  app = undefined;
  host.remove();
  vi.unstubAllGlobals();
});

it("names pages and tables by their translated titles, never by a table's id", async () => {
  await mountEditor();
  expect(optionsOf(selects()[0])).toEqual([
    "tr(page.customers)",
    "Orders",
    "Invoices",
  ]);
  await pick(0, "/orders");
  expect(optionsOf(selects()[1])).toEqual(["Orders (1)", "Done orders"]);
  expect(host.textContent).not.toContain("content");
});

it("opens a picked route with its hidden fields checked and saves the whole list", async () => {
  await mountEditor();
  await pick(0, "/customers");
  expect([isChecked("email"), isChecked("fax"), isChecked("name")]).toEqual([
    true,
    true,
    false,
  ]);
  await click(field("name"));
  await click(field("email"));
  await click(saveButton());
  expect(authFetch).toHaveBeenCalledWith(`${API}/entries`, {
    method: "PUT",
    body: { route: "/api/customers", fields: ["fax", "name"] },
  });
  expect(onSuccessCallback).toHaveBeenCalledOnce();
});

it("shows a field hidden in code checked and locked, and never sends it", async () => {
  await mountEditor({ route: "/api/customers" });
  expect(isChecked("iban")).toBe(true);
  expect(field("iban").disabled).toBe(true);
  expect(badges()).toEqual([
    "page.settings.ai_exclusions.editor_ui.in_code",
    "page.settings.ai_exclusions.editor_ui.not_found",
  ]);
  await click(saveButton());
  expect(authFetch).toHaveBeenLastCalledWith(`${API}/entries`, {
    method: "PUT",
    body: { route: "/api/customers", fields: ["email", "fax"] },
  });
});

it("shows each field by its translated header, its id beside it", async () => {
  await mountEditor({ route: "/api/customers" });
  expect(field("name").textContent).toContain("tr(col.name)");
  expect(field("name").querySelector("code")?.textContent).toBe("name");
  expect(field("fax").querySelector("code")).toBe(null);
});

it("saves nothing for a new route until a field is checked", async () => {
  await mountEditor();
  await pick(0, "/invoices");
  expect(saveButton().disabled).toBe(true);
  await click(field("total"));
  expect(saveButton().disabled).toBe(false);
});

it("lets an edited route be saved with no field left, which shows them all again", async () => {
  await mountEditor({ route: "/api/customers" });
  await click(field("email"));
  await click(field("fax"));
  expect(saveButton().disabled).toBe(false);
  await click(saveButton());
  expect(authFetch).toHaveBeenLastCalledWith(`${API}/entries`, {
    method: "PUT",
    body: { route: "/api/customers", fields: [] },
  });
});

it("leaves the table to pick on a page with several, saving nothing until one is", async () => {
  await mountEditor();
  await pick(0, "/orders");
  expect(selects()[1]?.value).toBe("");
  expect(saveButton().disabled).toBe(true);
});

it("presents the error and stays open when the save fails", async () => {
  await mountEditor({ route: "/api/customers" });
  authFetch.mockRejectedValueOnce(new Error("nope"));
  await click(saveButton());
  expect(presentError).toHaveBeenCalledOnce();
  expect(onSuccessCallback).not.toHaveBeenCalled();
});

it("says why and saves nothing when the pages and tables cannot be read", async () => {
  authFetch.mockRejectedValue(new Error("down"));
  await mountEditor({ route: "/api/customers" });
  expect(host.querySelector("[role='alert']")?.textContent).toBe(
    "page.settings.ai_exclusions.editor_ui.load_failed",
  );
  expect(saveButton().disabled).toBe(true);
});
