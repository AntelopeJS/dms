// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
  createApp,
  defineComponent,
  h,
  nextTick,
  provide,
  ref,
  shallowRef,
  Suspense,
  type App,
  type Component,
} from "vue";
import SelectMenu from "@nuxt/ui/components/SelectMenu.vue";
import Button from "@nuxt/ui/components/Button.vue";
import FormField from "@nuxt/ui/components/FormField.vue";
import type { DrawerOptions } from "../layers/dms-ui/app/composables/containers/types";
import { host, registerFormComponents, t } from "./helpers/form-runtime";
import { browserRuntime, engine } from "./helpers/api-data-runtime";
import {
  FORM_ENTRY_CONTEXT_KEY,
  type FormEntryContext,
} from "../layers/dms-ui/app/entries/composables/form/formEntryContext";
import { FORM_LAYOUT_CLASSES } from "../layers/dms-ui/app/entries/composables/form/formLayout";
import type { FormData } from "../layers/dms-ui/app/composables/form/types/value";
import type { TableFilter } from "../layers/dms-ui/app/entries/components/table/TableRoot";
import { defined } from "./helpers/defined";

type SearchParams = Record<string, string | string[] | undefined>;

let app: App | undefined;
let Relation: Component;
beforeEach(async () => {
  Relation = (
    await import("../layers/dms-ui/app/components/form/components/InputRelation.vue")
  ).default;
}, 60_000);
beforeEach(() => {
  Object.defineProperty(HTMLElement.prototype, "scrollIntoView", {
    configurable: true,
    value: vi.fn(),
  });
});
afterEach(() => {
  app?.unmount();
  Reflect.deleteProperty(HTMLElement.prototype, "scrollIntoView");
});

interface MountOptions {
  relationProps?: { filter?: TableFilter; initialValue?: undefined };
  hasPermission?: (id: string) => boolean;
  /** The form the picker fills; none for a table filter's picker. */
  formContext?: FormEntryContext;
  /** Wraps the picker in a form field of this label, as a form draws it. */
  fieldLabel?: string;
  /** What the `select` route answers; no row by default. */
  answer?: (params: SearchParams) => Promise<RelationAnswer>;
}

interface RelationAnswer {
  results: { value: string; label: string }[];
  total: number;
}

function formContextOf(state: FormData): FormEntryContext {
  return {
    state: ref<FormData>(state),
    initialValues: ref<FormData>(state),
    loading: ref(false),
    componentId: "ticket",
    pageId: "tickets",
    layoutClasses: () => FORM_LAYOUT_CLASSES.vertical,
    isFieldHidden: () => false,
    isFieldRequired: () => false,
    isReadOnly: ref(false),
    showsChanges: false,
    isFieldChanged: () => false,
    isFieldDisabled: () => false,
    baselineValue: () => undefined,
    fieldSaveState: () => "idle",
    retrySave: () => {},
  };
}

async function mountRelation(options: MountOptions = {}) {
  await engine.setupFrontendModules([]);
  vi.stubGlobal("useDmsAsyncData", engine.useDmsAsyncData);
  vi.stubGlobal("usePermissions", () => ({
    hasPermission: options.hasPermission ?? (() => true),
    loadPermissions: async () => {},
  }));
  vi.stubGlobal("useFileReadUrls", () => ({
    getUrl: () => undefined,
    resolve: vi.fn(),
  }));
  vi.stubGlobal("useLeaveGuard", () => ({ clearGuards: vi.fn() }));
  const authFetch = vi.fn(
    async (
      _url: string,
      request?: { params?: SearchParams },
    ): Promise<RelationAnswer> =>
      options.answer
        ? options.answer(request?.params ?? {})
        : { results: [], total: 0 },
  );
  vi.stubGlobal("useAuthFetch", () => ({ $authFetch: authFetch }));
  const presentError = vi.fn();
  vi.stubGlobal("useApiErrorPresenter", () => ({ presentError }));
  const drawer = shallowRef<DrawerOptions>();
  const open = vi.fn((options: DrawerOptions) => {
    expect(document.body.querySelector('[role="listbox"]')).toBeNull();
    expect(document.body.textContent).not.toContain(
      t("dms.form.relation.add_new"),
    );
    expect(document.activeElement).toBe(
      host.querySelector('[aria-haspopup="listbox"]'),
    );
    drawer.value = options;
    return {
      close: () => {
        drawer.value = undefined;
      },
    };
  });
  vi.stubGlobal("useDrawer", () => ({ open }));
  const selected = ref<string | undefined>("ann");
  const updates = vi.fn((value: string | undefined) => {
    selected.value = value;
  });
  const wrapper = defineComponent({
    setup:
      (_props, { slots }) =>
      () =>
        options.fieldLabel
          ? h(
              FormField,
              { name: "guest", label: options.fieldLabel },
              { default: () => slots.default?.() },
            )
          : slots.default?.(),
  });
  app = createApp({
    setup() {
      if (options.formContext) {
        provide(FORM_ENTRY_CONTEXT_KEY, options.formContext);
      }
    },
    render: () =>
      h("div", [
        h(wrapper, null, () =>
          h(Suspense, null, {
            default: () =>
              h(Relation, {
                id: options.fieldLabel ? "guest" : undefined,
                searchUrl: "/api/people",
                modelValue: selected.value,
                initialValue: [
                  { label: "Ann", value: "ann" },
                  { label: "Bob", value: "bob" },
                ],
                "onUpdate:modelValue": updates,
                ...options.relationProps,
                addForm: {
                  componentName: "Form",
                  options: {
                    componentId: "new",
                    pageId: "page",
                    submitUrl: "/api/people/new",
                    saveMode: "footer",
                    fields: [
                      {
                        id: "name",
                        label: "Name",
                        component: { componentName: "Text" },
                      },
                    ],
                  },
                },
              }),
          }),
        ),
        drawer.value
          ? h("section", { role: "dialog" }, [
              h(Suspense, null, {
                default: () =>
                  drawer.value
                    ? h(drawer.value.component, drawer.value.componentOptions)
                    : null,
              }),
            ])
          : null,
      ]),
  });
  registerFormComponents(app);
  app.component("USelectMenu", SelectMenu);
  app.component("UButton", Button);
  browserRuntime(app);
  app.mount(host);
  await vi.waitFor(() =>
    expect(host.querySelector('[aria-haspopup="listbox"]')).not.toBeNull(),
  );
  return { selected, updates, open, authFetch, presentError };
}

async function openMenu() {
  const trigger = defined(
    host.querySelector<HTMLButtonElement>('[aria-haspopup="listbox"]'),
  );
  trigger.click();
  await vi.waitFor(() =>
    expect(document.body.querySelector('[role="listbox"]')).not.toBeNull(),
  );
}

it("rejects a relation add action selected as a value or opened before its menu releases focus", async () => {
  const { selected, updates, open } = await mountRelation();
  await openMenu();
  const options = [...document.body.querySelectorAll('[role="option"]')];
  expect(options.map((option) => option.textContent)).toEqual(["Ann", "Bob"]);
  const add = defined(
    [...document.body.querySelectorAll("button")].find((entry) =>
      entry.textContent?.includes(t("dms.form.relation.add_new")),
    ),
  );
  add.click();
  await vi.waitFor(() =>
    expect(host.querySelector('[role="dialog"] input')).not.toBeNull(),
  );
  expect(open).toHaveBeenCalledOnce();
  expect(selected.value).toBe("ann");
  expect(updates).not.toHaveBeenCalled();
  const input = defined(
    host.querySelector<HTMLInputElement>('[role="dialog"] input'),
  );
  input.focus();
  input.value = "Carol";
  input.dispatchEvent(new Event("input", { bubbles: true }));
  await nextTick();
  expect(document.activeElement).toBe(input);
  expect(input.value).toBe("Carol");
  expect(host.querySelector('[role="dialog"]')?.textContent).toContain(
    t("dms.form.field_notes.changed"),
  );
});

it("rejects forwarding a repeated relation pick before its deselection", async () => {
  const { selected, updates } = await mountRelation();
  await openMenu();
  const option = defined(
    document.body.querySelector<HTMLElement>('[role="option"]'),
  );
  option.dispatchEvent(
    new KeyboardEvent("keydown", { key: "Enter", bubbles: true }),
  );
  await vi.waitFor(() => expect(selected.value).toBeUndefined());
  expect(updates).toHaveBeenCalledExactlyOnceWith(undefined);
});

const ACTIVE = { accessorKey: "isArchived", mode: "ne", value: "true" };

async function searchParamsOnOpen(options: MountOptions) {
  const { authFetch } = await mountRelation({
    ...options,
    relationProps: { filter: ACTIVE },
  });
  await openMenu();
  await vi.waitFor(() => expect(authFetch).toHaveBeenCalled());
  return authFetch.mock.calls[0]?.[1]?.params;
}

it("searches a form's picker with its fixed filter", async () => {
  const params = await searchParamsOnOpen({ formContext: formContextOf({}) });
  expect(params).toMatchObject({ filter_isArchived: "ne:true" });
});

it("leaves the fixed filter out of a table filter's picker", async () => {
  const params = await searchParamsOnOpen({});
  expect(params).not.toHaveProperty("filter_isArchived");
});

it("says why its rows are missing when the server refuses the search", async () => {
  const refusal = Object.assign(new Error("Forbidden"), { status: 403 });
  const { presentError } = await mountRelation({
    answer: async () => {
      throw refusal;
    },
  });
  await openMenu();
  await vi.waitFor(() =>
    expect(presentError).toHaveBeenCalledExactlyOnceWith(refusal, {
      fallbackKey: "dms.form.error_title",
    }),
  );
});

it("names a pick shown as not found by the row a later search answers", async () => {
  const people = [
    { label: "Ann", value: "ann" },
    { label: "Bob", value: "bob" },
  ];
  await mountRelation({
    relationProps: { initialValue: undefined },
    answer: async ({ ids, search }) => {
      if (ids) throw new Error("Service unavailable");
      const results = people.filter(({ value }) => !search || value === search);
      return { results, total: results.length };
    },
  });
  const trigger = defined(
    host.querySelector<HTMLButtonElement>('[aria-haspopup="listbox"]'),
  );
  const notFound = t("dms.form.relation.not_found");
  await vi.waitFor(() => expect(trigger.textContent).toContain(notFound));
  expect(trigger.title).toBe("ann");

  await openMenu();
  await vi.waitFor(() => expect(trigger.textContent).toContain("Ann"));
  expect(trigger.title).toBe("");
  const options = () =>
    [...document.body.querySelectorAll('[role="option"]')].map((option) =>
      option.textContent?.trim(),
    );
  expect(options()).toEqual(["Ann", "Bob"]);

  const search = defined(document.body.querySelector("input"));
  search.value = "bob";
  search.dispatchEvent(new Event("input", { bubbles: true }));
  await new Promise((resolve) => setTimeout(resolve, 300));
  expect(trigger.textContent).toContain("Ann");
});

it("offers a member no relation add whose table declares no add permission", async () => {
  await mountRelation({ hasPermission: (id) => id !== "*" });
  await openMenu();
  expect(document.body.textContent).not.toContain(
    t("dms.form.relation.add_new"),
  );
});

it("names the trigger of a labelled relation field by its label and keeps 'Show options' as a description; fails on an aria-label that hides the label", async () => {
  await mountRelation({ fieldLabel: "Guest" });
  const trigger = defined(
    host.querySelector<HTMLButtonElement>('[aria-haspopup="listbox"]'),
  );
  expect(trigger.getAttribute("aria-label")).toBeNull();
  expect([...(trigger.labels ?? [])].map((label) => label.textContent)).toEqual(
    [expect.stringContaining("Guest")],
  );
  expect(trigger.getAttribute("aria-description")).toBe(
    t("dms.a11y.show_options"),
  );
});
