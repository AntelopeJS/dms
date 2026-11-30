// @vitest-environment jsdom
/**
 * A drawer or a modal gives the page its clicks back as soon as it starts
 * closing, not once its panel has finished animating out. Reka sets
 * `pointer-events: none` on the body twice while a modal layer is mounted --
 * from the content's dismissable layer and from the backdrop's scroll lock --
 * and both stay mounted through their exit animations: the containers stub
 * the Nuxt UI component with reka's real dialog (the copy Nuxt UI pins, which
 * vaul and UModal run on), its content held mounted by an exit animation as
 * it is while the panel slides or scales away, and a backdrop that holds
 * reka's scroll lock until it unmounts, as it does while it fades out. The
 * page is given back by the observer the DMS installs on every page, whoever
 * renders the dialog: a plain reka dialog stands for UModal, USlideover and
 * the confirm dialogs.
 *
 * @packageDocumentation
 */
import { realpathSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import {
  computed,
  createApp,
  defineComponent,
  h,
  nextTick,
  provide,
  reactive,
  ref,
  watch,
  type App,
  type Component,
  type Ref,
  type VNode,
} from "vue";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  UNCOVERED_ATTRIBUTE,
  watchClosingLayers,
} from "../layers/dms-ui/app/entries/composables/containers/closingLayers";

import { DialogRoot as LayerDialogRoot } from "reka-ui";
import {
  isFunction,
  isNull,
  isObject,
} from "../layers/dms-core/app/utils/type-check";
import { defined } from "./helpers/defined";

const nuxtUiDir = realpathSync(join(process.cwd(), "node_modules/@nuxt/ui"));
const nuxtUiRequire = createRequire(join(nuxtUiDir, "package.json"));

function isComponent(value: unknown): value is Component {
  return isObject(value) && !isNull(value) && isFunction(value.setup);
}

const nuxtUiReka: unknown = await import(
  pathToFileURL(nuxtUiRequire.resolve("reka-ui")).href
);

function rekaComponent(name: string): Component {
  const component =
    isObject(nuxtUiReka) &&
    !isNull(nuxtUiReka) &&
    Object.hasOwn(nuxtUiReka, name)
      ? nuxtUiReka[name]
      : undefined;
  if (!isComponent(component)) {
    throw new Error(`Nuxt UI's reka-ui exports no ${name} component`);
  }
  return component;
}

const DialogContent = rekaComponent("DialogContent");
const DialogRoot = rekaComponent("DialogRoot");

const useBodyScrollLock: unknown =
  isObject(nuxtUiReka) && !isNull(nuxtUiReka)
    ? nuxtUiReka.useBodyScrollLock
    : undefined;
if (!isFunction(useBodyScrollLock)) {
  throw new Error("Nuxt UI's reka-ui exports no useBodyScrollLock");
}

/** An exit animation reka waits on: the content stays mounted once closed. */
const EXIT_ANIMATION = { animationName: "dms-leave" };

const BackdropStub = defineComponent({
  setup() {
    useBodyScrollLock(true);
    return () => h("div", { "data-slot": "overlay" });
  },
});

let app: App | undefined;
let host: HTMLDivElement;
let outside: HTMLButtonElement;
let closeRequests: number;
let stopReleasing: () => void;

const ContainerStub = defineComponent({
  props: { open: Boolean, content: Object },
  emits: ["update:open", "close:prevent"],
  setup(props, { slots, emit }) {
    return () =>
      h(
        DialogRoot,
        {
          open: props.open,
          "onUpdate:open": (value: boolean) => emit("update:open", value),
        },
        () => [
          h(BackdropStub),
          h(
            DialogContent,
            {
              "data-slot": "content",
              ...props.content,
              style: [props.content?.style, EXIT_ANIMATION],
              onPointerDownOutside: (event: Event) => {
                event.preventDefault();
                emit("close:prevent");
              },
            },
            () =>
              h(LayerDialogRoot, null, () => [
                slots.header?.(),
                slots.body?.(),
              ]),
          ),
        ],
      );
  },
});

const passThroughStub = defineComponent({
  setup:
    (_props, { slots }) =>
    () =>
      h("div", slots.default?.()),
});

async function mountContainer(
  container: Component,
  props: NonNullable<VNode["props"]> = {},
): Promise<void> {
  const isOpen = ref(true);
  app = createApp({
    setup: () => () =>
      h(container, {
        title: "Customer",
        containerId: "container-1",
        component: defineComponent({ render: () => null }),
        open: isOpen.value,
        "onUpdate:open": (value: boolean) => (isOpen.value = value),
        "onClose:prevent": () => closeRequests++,
        ...props,
      }),
  });
  app.component("UDrawer", ContainerStub);
  app.component("UModal", ContainerStub);
  app.component("UContainer", passThroughStub);
  app.component("UButton", (buttonProps: NonNullable<VNode["props"]>) =>
    h("button", { ...buttonProps }),
  );
  app.component("USkeleton", () => h("span"));
  app.mount(host);
  await nextTick();

  await vi.advanceTimersByTimeAsync(0);
}

const bodyPointerEvents = () => document.body.style.pointerEvents;

function pointer(type: string, target: Element): void {
  target.dispatchEvent(
    new PointerEvent(type, {
      bubbles: true,
      button: 0,
      pointerId: 1,
      pointerType: "mouse",
      clientX: 500,
    }),
  );
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  host = document.createElement("div");
  outside = document.createElement("button");
  outside.textContent = "Another row";
  document.body.append(host, outside);
  document.body.style.pointerEvents = "";
  closeRequests = 0;
  stopReleasing = watchClosingLayers(document);
  vi.stubGlobal("ref", ref);
  vi.stubGlobal("computed", computed);
  vi.stubGlobal("watch", watch);
  vi.stubGlobal("provide", provide);
  vi.stubGlobal("useDmsCookie", () => ref(null));
  vi.stubGlobal("useLeaveGuard", () => ({
    executeGuards: async () => true,
    clearGuards: vi.fn(),
  }));
  vi.stubGlobal("useDmsRoute", () => reactive({ path: "/" }));
  vi.stubGlobal("useI18n", () => ({ t: (key: string) => key }));
});

afterEach(() => {
  stopReleasing();
  app?.unmount();
  app = undefined;
  host.remove();
  outside.remove();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

type ContainerLoader = () => Promise<{ default: Component }>;

const loadDrawer: ContainerLoader = () =>
  import("../layers/dms-ui/app/entries/components/containers/drawer/DynamicDrawer");
const loadModal: ContainerLoader = () =>
  import("../layers/dms-ui/app/entries/components/containers/modal/DynamicModal");

const CONTAINERS: Array<
  [string, ContainerLoader, NonNullable<VNode["props"]>]
> = [
  ["side drawer", loadDrawer, { direction: "right" }],
  ["bottom drawer", loadDrawer, { direction: "bottom" }],
  ["modal", loadModal, {}],
];

describe.each(CONTAINERS)("closing a %s", (_name, load, props) => {
  it("blocks the page's pointer events while it is open", async () => {
    const { default: container } = await load();
    await mountContainer(container, props);
    expect(bodyPointerEvents()).toBe("none");
  });

  it("gives them back as soon as it starts closing, while still mounted", async () => {
    const { default: container } = await load();
    await mountContainer(container, props);
    defined(
      host.querySelector<HTMLButtonElement>(
        "button[aria-label='dms.a11y.close']",
      ),
    ).click();
    await vi.advanceTimersByTimeAsync(0);

    expect(host.querySelector("[data-slot='content']")).not.toBeNull();
    expect(host.querySelector("[data-slot='overlay']")).not.toBeNull();
    expect(bodyPointerEvents()).toBe("");
  });

  it("keeps them blocked while another container stays open", async () => {
    const { default: container } = await load();
    const below = document.createElement("div");
    document.body.append(below);
    const belowApp = createApp(() =>
      h(container, {
        ...props,
        title: "Below",
        containerId: "container-below",
        component: defineComponent({ render: () => null }),
        open: true,
      }),
    );
    belowApp.component("UDrawer", ContainerStub);
    belowApp.component("UModal", ContainerStub);
    belowApp.component("UContainer", passThroughStub);
    belowApp.component("UButton", () => h("button"));
    belowApp.component("USkeleton", () => h("span"));
    belowApp.mount(below);
    try {
      await mountContainer(container, props);
      defined(
        host.querySelector<HTMLButtonElement>(
          "button[aria-label='dms.a11y.close']",
        ),
      ).click();
      await vi.advanceTimersByTimeAsync(0);
      expect(bodyPointerEvents()).toBe("none");
    } finally {
      belowApp.unmount();
      below.remove();
    }
  });
});

describe("a drawer resized by its handle", () => {
  async function resize(): Promise<void> {
    const { default: DynamicDrawer } = await loadDrawer();
    await mountContainer(DynamicDrawer, { direction: "right" });
    const handle = defined(host.querySelector("[data-dms-drawer-handle]"));
    pointer("pointerdown", handle);
    pointer("pointermove", handle);
    pointer("pointerup", handle);
    await vi.advanceTimersByTimeAsync(0);
  }

  it("closes on the first press outside it after the resize", async () => {
    await resize();
    pointer("pointerdown", outside);
    await vi.advanceTimersByTimeAsync(0);
    expect(closeRequests).toBe(1);
  });

  it("is not closed by the resize itself", async () => {
    await resize();
    expect(closeRequests).toBe(0);
  });
});

describe("closing any other dialog", () => {
  function mountDialog(isOpen: Ref<boolean>, target: HTMLElement): App {
    const dialog = createApp(() =>
      h(DialogRoot, { open: isOpen.value }, () => [
        h(BackdropStub),
        h(DialogContent, { style: EXIT_ANIMATION }, () => "Save the view"),
      ]),
    );
    dialog.mount(target);
    return dialog;
  }

  it("gives the page its clicks back as soon as it starts closing", async () => {
    const isOpen = ref(true);
    app = mountDialog(isOpen, host);
    await nextTick();
    expect(bodyPointerEvents()).toBe("none");
    isOpen.value = false;
    await vi.advanceTimersByTimeAsync(0);
    expect(host.querySelector("[role='dialog']")).not.toBeNull();
    expect(bodyPointerEvents()).toBe("");
  });

  it("keeps the page blocked while a dialog below stays open", async () => {
    const below = document.createElement("div");
    document.body.append(below);
    const belowApp = mountDialog(ref(true), below);
    try {
      const isOpen = ref(true);
      app = mountDialog(isOpen, host);
      await nextTick();
      isOpen.value = false;
      await vi.advanceTimersByTimeAsync(0);
      expect(bodyPointerEvents()).toBe("none");
    } finally {
      belowApp.unmount();
      below.remove();
    }
  });

  it("leaves the page blocked without the observer, as reka alone does", async () => {
    stopReleasing();
    const isOpen = ref(true);
    app = mountDialog(isOpen, host);
    await nextTick();
    isOpen.value = false;
    await vi.advanceTimersByTimeAsync(0);
    expect(bodyPointerEvents()).toBe("none");
  });
});

describe("a dialog closing over one that stays open", () => {
  const mounted: Array<[App, HTMLElement]> = [];

  function mountDialog(isOpen: Ref<boolean>, title: string): App {
    const target = document.createElement("div");
    document.body.append(target);
    const dialog = createApp(() =>
      h(DialogRoot, { open: isOpen.value }, () => [
        h(BackdropStub),
        h(DialogContent, { style: EXIT_ANIMATION }, () => title),
      ]),
    );
    dialog.mount(target);
    mounted.push([dialog, target]);
    return dialog;
  }

  const layer = (title: string) =>
    defined(
      [...document.querySelectorAll("[role='dialog']")].find(
        (dialog) => dialog.textContent === title,
      ),
    );
  const isUncovered = (title: string) =>
    layer(title).hasAttribute(UNCOVERED_ATTRIBUTE);

  async function closeConfirmOverDrawer(): Promise<App> {
    mountDialog(ref(true), "Drawer");
    const isOpen = ref(true);
    const confirm = mountDialog(isOpen, "Discard changes?");
    await vi.advanceTimersByTimeAsync(0);
    isOpen.value = false;
    await vi.advanceTimersByTimeAsync(0);
    return confirm;
  }

  afterEach(() => {
    for (const [dialog, target] of mounted.splice(0)) {
      dialog.unmount();
      target.remove();
    }
  });

  it("gives the dialog below its clicks back while it animates out", async () => {
    await closeConfirmOverDrawer();
    expect(isUncovered("Drawer")).toBe(true);
    expect(isUncovered("Discard changes?")).toBe(false);
    expect(bodyPointerEvents()).toBe("none");
  });

  it("lets reka take over once it has unmounted", async () => {
    const confirm = await closeConfirmOverDrawer();
    confirm.unmount();
    await vi.advanceTimersByTimeAsync(0);
    expect(isUncovered("Drawer")).toBe(false);
  });

  it("covers the dialog below again when another one opens above it", async () => {
    await closeConfirmOverDrawer();
    mountDialog(ref(true), "Send again?");
    await vi.advanceTimersByTimeAsync(0);
    expect(isUncovered("Drawer")).toBe(false);
    expect(isUncovered("Send again?")).toBe(false);
  });

  it("marks nothing when no dialog stays open", async () => {
    const isOpen = ref(true);
    mountDialog(isOpen, "Save the view");
    await vi.advanceTimersByTimeAsync(0);
    isOpen.value = false;
    await vi.advanceTimersByTimeAsync(0);
    expect(document.querySelector(`[${UNCOVERED_ATTRIBUTE}]`)).toBeNull();
  });
});

describe("a dialog unmounting after its close", () => {
  let trigger: HTMLButtonElement;
  const mounted: Array<[App, HTMLElement]> = [];

  function mountDialog(isOpen: Ref<boolean>): App {
    const target = document.createElement("div");
    document.body.append(target);
    const dialog = createApp(() =>
      h(DialogRoot, { open: isOpen.value }, () => [
        h(DialogContent, { style: EXIT_ANIMATION }, () =>
          h("button", "Cancel"),
        ),
      ]),
    );
    dialog.mount(target);
    mounted.push([dialog, target]);
    return dialog;
  }

  async function closeThenUnmount(meanwhile: () => void): Promise<void> {
    const isOpen = ref(true);
    const dialog = mountDialog(isOpen);
    await vi.advanceTimersByTimeAsync(0);
    isOpen.value = false;
    await vi.advanceTimersByTimeAsync(0);
    meanwhile();
    await vi.advanceTimersByTimeAsync(0);
    dialog.unmount();
    await vi.advanceTimersByTimeAsync(0);
  }

  beforeEach(() => {
    trigger = document.createElement("button");
    trigger.textContent = "Save current view";
    document.body.append(trigger);
    trigger.focus();
  });

  afterEach(() => {
    for (const [dialog, target] of mounted.splice(0)) {
      dialog.unmount();
      target.remove();
    }
    trigger.remove();
  });

  it("gives the focus back to its trigger when nothing opened since", async () => {
    await closeThenUnmount(() => {});
    expect(document.activeElement).toBe(trigger);
  });

  it("leaves it alone once a click on the page opened another one", async () => {
    const triggerFocus = vi.fn();
    trigger.addEventListener("focus", triggerFocus);
    await closeThenUnmount(() => mountDialog(ref(true)));
    expect(triggerFocus).not.toHaveBeenCalled();
  });

  it("gives it back when closing over one that stays open", async () => {
    mountDialog(ref(true));
    await vi.advanceTimersByTimeAsync(0);
    const inDrawer = defined(defined(mounted[0])[1].querySelector("button"));
    inDrawer.focus();
    await closeThenUnmount(() => {});
    expect(document.activeElement).toBe(inDrawer);
  });
});
