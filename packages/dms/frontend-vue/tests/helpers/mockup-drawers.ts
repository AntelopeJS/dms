import {
  createApp,
  defineComponent,
  h,
  markRaw,
  type App,
  type Component,
} from "vue";
import { DialogContent, DialogRoot } from "reka-ui";
import { vi } from "vitest";
import { UButton, UIcon } from "./mockup-ui-stubs";
import { flush } from "./mockup-runtime";

/**
 * Nuxt UI's drawer on Reka's dialog: the content is a dismissable layer that
 * takes Escape, which the drawer, not being dismissible, turns into
 * `close:prevent`, as the real one does.
 */
const UDrawer = defineComponent({
  props: { open: Boolean, title: String },
  emits: ["update:open", "close:prevent"],
  setup(props, { emit, slots }) {
    return () =>
      h(DialogRoot, { open: props.open }, () =>
        h(
          DialogContent,
          {
            "aria-describedby": undefined,
            onEscapeKeyDown: (event: Event) => {
              event.preventDefault();
              emit("close:prevent");
            },
          },
          () => [slots.header?.(), slots.body?.()],
        ),
      );
  },
});

const UContainer = defineComponent({
  setup:
    (_props, { slots }) =>
    () =>
      h("div", slots.default?.()),
});

const USkeleton = () => h("span");

interface TabItem {
  value: string;
  label: string;
  badge?: number;
}

/** Nuxt UI's tabs as a button per item, the badge in the `trailing` slot. */
const UTabs = defineComponent({
  props: { modelValue: String, items: { type: Array<TabItem>, default: [] } },
  emits: ["update:modelValue"],
  setup(props, { emit, slots, attrs }) {
    return () =>
      h(
        "div",
        { ...attrs, role: "tablist" },
        props.items.map((item) =>
          h(
            "button",
            {
              type: "button",
              role: "tab",
              "aria-selected": String(item.value === props.modelValue),
              "data-value": item.value,
              onClick: () => emit("update:modelValue", item.value),
            },
            [item.label, slots.trailing?.({ item })],
          ),
        ),
      );
  },
});

const DRAWER_STUBS = {
  UDrawer,
  UContainer,
  USkeleton,
  UTabs,
  UButton,
  UIcon,
} satisfies Record<string, Component>;

let drawers: { app: App; host: HTMLElement } | undefined;

/**
 * Mounts Nuxt UI's overlay provider beside the viewer, so a drawer a
 * component opens with `useDrawer` is drawn, and stubs the globals the
 * drawer reads.
 */
export async function mountDrawers(): Promise<void> {
  const { useOverlay } =
    await import("@nuxt/ui/runtime/composables/useOverlay.js");
  const { default: OverlayProvider } =
    await import("@nuxt/ui/runtime/components/OverlayProvider.vue");
  const { useDrawer } =
    await import("../../layers/dms-ui/app/composables/containers/useDrawer");
  vi.stubGlobal("markRaw", markRaw);
  vi.stubGlobal("useOverlay", useOverlay);
  vi.stubGlobal("useDrawer", useDrawer);
  vi.stubGlobal("useLeaveGuard", () => ({
    executeGuards: async () => true,
    clearGuards: vi.fn(),
  }));
  const host = document.createElement("div");
  document.body.append(host);
  const app = createApp(OverlayProvider);
  for (const [name, component] of Object.entries(DRAWER_STUBS)) {
    app.component(name, component);
  }
  app.mount(host);
  drawers = { app, host };
  await flush();
}

/** Unmounts the overlay provider, and the drawer it still draws. */
export function unmountDrawers(): void {
  drawers?.app.unmount();
  drawers?.host.remove();
  drawers = undefined;
}

/** The first element of the drawers' host that matches. */
export const findInDrawers = (selector: string) =>
  drawers?.host.querySelector<HTMLElement>(selector) ?? null;

/** Every element of the drawers' host that matches. */
export const allInDrawers = (selector: string) => [
  ...(drawers?.host.querySelectorAll<HTMLElement>(selector) ?? []),
];

/** Clicks the first element of the drawers' host that matches. */
export async function clickInDrawers(selector: string): Promise<void> {
  findInDrawers(selector)?.click();
  await flush();
}
