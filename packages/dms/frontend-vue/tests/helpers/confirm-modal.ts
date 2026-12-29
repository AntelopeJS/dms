import {
  computed,
  createApp,
  defineComponent,
  h,
  nextTick,
  ref,
  type App,
  type Component,
} from "vue";
import { afterEach, beforeEach, vi } from "vitest";
import { DialogRoot } from "reka-ui";
import ConfirmModal from "../../layers/dms-ui/app/components/confirm/ConfirmModal.vue";

const Slots = defineComponent({
  setup:
    (_, { slots }) =>
    () =>
      h("div", [slots.header?.(), slots.body?.(), slots.footer?.()]),
});

const Empty = defineComponent({ setup: () => () => null });

const EMPTY_COMPONENTS = [
  "UIcon",
  "UKbd",
  "UInput",
  "UFormField",
  "UAlert",
  "I18nT",
  "DmsIconWell",
];

export type ConfirmModalProps = Pick<
  InstanceType<typeof ConfirmModal>["$props"],
  "title"
> &
  Partial<Omit<InstanceType<typeof ConfirmModal>["$props"], "title" | "style">>;

export interface ConfirmModalHarnessOptions<
  Globals extends Record<string, unknown> = Record<never, never>,
> {
  components: Record<string, Component>;
  globals?: Globals;
}

/** Shared jsdom harness for `ConfirmModal` tests: stubs, mount/unmount and flush. */
export function createConfirmModalHarness<
  Globals extends Record<string, unknown> = Record<never, never>,
>(options: ConfirmModalHarnessOptions<Globals>) {
  let app: App | undefined;
  let host!: HTMLDivElement;
  const closed = vi.fn();

  async function flush(): Promise<void> {
    for (let tick = 0; tick < 6; tick++) await nextTick();
  }

  function mount(props: ConfirmModalProps): void {
    app = createApp({
      render: () =>
        h(DialogRoot, null, () =>
          h(ConfirmModal, { onClose: closed, ...props }),
        ),
    });
    app.config.globalProperties.$t = (key: string) => key;
    app.component("UModal", Slots);
    for (const name of EMPTY_COMPONENTS) {
      if (!(name in options.components)) app.component(name, Empty);
    }
    for (const [name, component] of Object.entries(options.components)) {
      app.component(name, component);
    }
    app.mount(host);
  }

  beforeEach(() => {
    const globals = {
      ref,
      computed,
      useI18n: () => ({ t: (key: string) => key }),
      useTranslation: () => ({
        processApiMessage: (message: string) => message,
      }),
      resolveDmsComponent: () => undefined,
      ...options.globals,
    };
    for (const [name, value] of Object.entries(globals)) {
      vi.stubGlobal(name, value);
    }
    host = document.createElement("div");
    document.body.append(host);
    closed.mockReset();
  });

  afterEach(() => {
    app?.unmount();
    app = undefined;
    host.remove();
    vi.unstubAllGlobals();
  });

  return {
    get host() {
      return host;
    },
    mount,
    flush,
    closed,
  };
}
