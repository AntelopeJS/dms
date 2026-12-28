import { afterEach, vi } from "vitest";
import { DialogRoot } from "reka-ui";
import { createApp, defineComponent, h, ref, Suspense, type App } from "vue";
import Form from "@nuxt/ui/components/Form.vue";
import FormField from "@nuxt/ui/components/FormField.vue";
import type { DmsFrontendRuntime } from "#dms/frontend-module";
import type { FormProps } from "../../layers/dms-ui/app/composables/form/types/props";
import { engine } from "./api-data-runtime";
import { host, registerFormComponents } from "./form-runtime";
import { settle, textField } from "./live-form";

/** Where a row's form opens: in the DMS's drawer or modal, or on the page. */
export type FormPlace = "drawer" | "modal" | "page";

interface RowFormOptions extends Partial<FormProps> {
  /** Whether the panel stays mounted once closed, until `leave()`. */
  animates?: boolean;
  /** Whether a save closes the drawer or the modal, as a table's does. */
  closesOnSave?: boolean;
}

const PassThrough = defineComponent({
  setup:
    (_props, { slots }) =>
    () =>
      h("div", slots.default?.()),
});

function panel(animates: boolean) {
  return defineComponent({
    props: { open: Boolean },
    setup: (props, { slots }) => {
      return () =>
        props.open || animates
          ? h(DialogRoot, null, () => [slots.header?.(), slots.body?.()])
          : null;
    },
  });
}

const opened = new Set<App>();

afterEach(() => {
  for (const app of opened) app.unmount();
  opened.clear();
});

const CONTAINERS = {
  drawer: () =>
    import("../../layers/dms-ui/app/build/components/containers/drawer/DynamicDrawer.vue"),
  modal: () =>
    import("../../layers/dms-ui/app/build/components/containers/modal/DynamicModal.vue"),
};

/** The options of the form that edits one row of the people table. */
export const ROW_FORM: FormProps = {
  componentId: "people-edit",
  pageId: "people-p1",
  saveMode: "footer",
  fields: [textField("name")],
  schema: { type: "object", properties: { name: { type: "string" } } },
  fetchUrl: "/api/people/get?id=p1&_presence=1",
  submitUrl: "/api/save",
};

/**
 * Opens the form of a row on `runtime`, over the requests the test stubbed.
 * The form opened last is the one `inputOf`, `typeIn` and `submitForm` reach.
 */
export async function openRowForm(
  place: FormPlace,
  runtime: DmsFrontendRuntime,
  { animates = true, closesOnSave = true, ...props }: RowFormOptions = {},
) {
  const { default: FormBlock } =
    await import("../../layers/dms-ui/app/components/form/FormBlock.vue");
  const isOpen = ref(true);
  const close = () => {
    isOpen.value = false;
  };
  const options: FormProps = { ...ROW_FORM, ...props };
  const element = document.createElement("div");
  host.prepend(element);
  let app: App;
  if (place === "page") {
    app = createApp(() =>
      h(Suspense, null, { default: () => h(FormBlock, options) }),
    );
  } else {
    vi.stubGlobal("useDmsCookie", () => ref(null));
    const { useLeaveGuard } =
      await import("../../layers/dms-core/app/composables/leave-guard/useLeaveGuard");
    vi.stubGlobal("useLeaveGuard", useLeaveGuard);
    const { default: Container } = await CONTAINERS[place]();
    app = createApp(() =>
      h(Container, {
        title: "Edit person",
        containerId: "people-edit-p1",
        component: FormBlock,
        componentOptions: {
          ...options,
          ...(closesOnSave && { onSuccessCallback: close }),
        },
        open: isOpen.value,
        "onUpdate:open": (value: boolean) => {
          isOpen.value = value;
        },
      }),
    );
  }
  registerFormComponents(app);
  app.component("UForm", Form);
  app.component("UFormField", FormField);
  app.component("UDrawer", panel(animates));
  app.component("UModal", panel(animates));
  app.component("UContainer", PassThrough);
  app.component("USkeleton", PassThrough);
  engine.provideDmsFrontendRuntime(app, runtime);
  app.mount(element);
  opened.add(app);
  await settle();
  return {
    close,
    /** The panel has animated out: the form unmounts. */
    async leave() {
      app.unmount();
      opened.delete(app);
      element.remove();
      await settle();
    },
  };
}
