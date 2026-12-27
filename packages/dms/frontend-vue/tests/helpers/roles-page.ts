import { expect, vi, type Mock } from "vitest";
import {
  createApp,
  defineComponent,
  h,
  nextTick,
  ref,
  Suspense,
  type App,
  type Component,
} from "vue";
import { interpolateUrl } from "../../layers/dms-core/app/utils/url-interpolation";
import { useTranslation } from "../../layers/dms-core/app/composables/translation/useTranslation";
import { useConfirm } from "../../layers/dms-ui/app/composables/confirm/useConfirm";
import { providePageHeaderActions } from "../../layers/dms-ui/app/composables/layout/usePageHeaderActions";
import SaveBar from "../../layers/dms-ui/app/components/save-bar/SaveBar.vue";
import {
  browserRuntime,
  stubApiData,
  type ApiAnswer,
} from "./api-data-runtime";
import { installAuthSettingsRuntime } from "./auth-settings-runtime";
import { defined } from "./defined";

/** Base path of the roles page API. */
export const ROLES_API = "/dms/pages/settings/workspace/roles";

/** A checkbox reporting its state as `aria-checked`, a click toggling it. */
export const CheckboxStub = defineComponent({
  props: { modelValue: [Boolean, String], disabled: Boolean },
  emits: ["update:modelValue"],
  setup:
    (props, { emit }) =>
    () =>
      h("button", {
        type: "button",
        role: "checkbox",
        "aria-checked": String(props.modelValue),
        onClick: (event: Event) => {
          event.stopPropagation();
          emit("update:modelValue", props.modelValue !== true);
        },
      }),
});

const Input = defineComponent({
  props: { modelValue: String },
  emits: ["update:modelValue"],
  setup: (props, { emit, expose }) => {
    const inputRef = ref<HTMLInputElement>();
    expose({ inputRef });
    return () =>
      h("input", {
        ref: inputRef,
        value: props.modelValue,
        onInput: () => emit("update:modelValue", defined(inputRef.value).value),
      });
  },
});

const Button = defineComponent({
  props: { label: String, disabled: Boolean },
  setup:
    (props, { slots }) =>
    () =>
      h("button", { disabled: props.disabled }, [
        props.label,
        slots.default?.(),
      ]),
});

const FormField = defineComponent({
  props: { label: String, error: String },
  setup:
    (props, { slots }) =>
    () =>
      h("div", { "data-field": props.label }, [
        slots.default?.(),
        props.error ? h("p", props.error) : null,
      ]),
});

const DropdownMenu = defineComponent(
  (props: { items: { label: string; onSelect: () => void }[] }) => () =>
    h(
      "div",
      props.items.map((item) =>
        h("button", { onClick: item.onSelect }, item.label),
      ),
    ),
  { props: { items: { type: Array, required: true } } },
);

const EMPTY_COMPONENTS = [
  "UIcon",
  "UAvatar",
  "UBadge",
  "UTooltip",
  "DmsMeterBar",
  "DmsIconWell",
  "DmsNoticeBanner",
];

/** What the roles page reads from the runtime, its API calls going to `authFetch`. */
export function stubRolesPageRuntime(
  authFetch: (...args: never[]) => Promise<ApiAnswer>,
  addToast: Mock,
): void {
  installAuthSettingsRuntime();
  stubApiData(authFetch);
  vi.stubGlobal("h", h);
  vi.stubGlobal("useI18n", () => ({ t: (key: string) => key }));
  vi.stubGlobal("useToast", () => ({ add: addToast }));
  vi.stubGlobal("useTranslation", useTranslation);
  vi.stubGlobal("useConfirm", useConfirm);
  vi.stubGlobal("interpolateUrl", interpolateUrl);
  vi.stubGlobal("useHomepage", () => "/");
  vi.stubGlobal("useDmsRoute", () => ({
    path: "/settings/workspace/roles",
    query: {},
  }));
}

/** Lets the page's requests settle and its renders flush. */
export async function flush(): Promise<void> {
  for (let tick = 0; tick < 8; tick++) await nextTick();
  await new Promise((resolve) => setTimeout(resolve));
}

/** The name field of the role editor. */
export function nameInput(host: HTMLElement): HTMLInputElement {
  return defined(
    host.querySelector<HTMLInputElement>(
      'input[placeholder="page.settings.roles.editor.placeholder_name"]',
    ),
  );
}

/** The button whose text is `label`. */
export function button(host: HTMLElement, label: string): HTMLButtonElement {
  return defined(
    [...host.querySelectorAll("button")].find(
      (element) => element.textContent?.trim() === label,
    ),
  );
}

/** Mounts the roles page under its header buttons, once its role editor shows. */
export async function mountRolesPage(host: HTMLElement): Promise<App> {
  const { default: RolesPage } =
    await import("../../layers/dms-layout/app/custom-pages/settings/roles.vue");
  const app = createApp({
    setup: () => {
      const { actions } = providePageHeaderActions();
      return () => [actions.value?.(), h(Suspense, null, () => h(RolesPage))];
    },
  });
  browserRuntime(app);
  const components = {
    DmsSaveBar: SaveBar,
    UInput: Input,
    UButton: Button,
    UFormField: FormField,
    UDropdownMenu: DropdownMenu,
    UCheckbox: CheckboxStub,
  } satisfies Record<string, Component>;
  for (const [name, component] of Object.entries(components))
    app.component(name, component);
  for (const name of EMPTY_COMPONENTS) app.component(name, () => null);
  app.mount(host);
  await vi.waitFor(() => expect(nameInput(host)).toBeTruthy());
  return app;
}
