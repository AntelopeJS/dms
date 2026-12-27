// @vitest-environment jsdom
/**
 * A dialog or container leaves nothing behind once closed, on the real
 * overlay list of Nuxt UI: a page left open all day must not keep every
 * dialog it ever showed, with its props. The handle of a closed container
 * stays safe to call.
 *
 * @packageDocumentation
 */
import * as vue from "vue";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { useOverlay } from "@nuxt/ui/runtime/composables/useOverlay.js";
import OverlayProvider from "@nuxt/ui/runtime/components/OverlayProvider.vue";
import { openDynamicContainer } from "../layers/dms-ui/app/composables/containers/openDynamicContainer";
import { useConfirm } from "../layers/dms-ui/app/composables/confirm/useConfirm";
import { usePresenceEditWarning } from "../layers/dms-ui/app/composables/confirm/usePresenceEditWarning";
import { engine } from "./helpers/api-data-runtime";
import { defined } from "./helpers/defined";

const Dialog = vue.defineComponent({
  props: { open: Boolean },
  emits: ["update:open", "close", "after:leave"],
  setup(props, { emit }) {
    vue.watch(
      () => props.open,
      (isOpen) => {
        if (!isOpen) emit("after:leave");
      },
    );
    return () => vue.h("button", { onClick: () => emit("close", true) });
  },
});

const host = document.createElement("div");
const overlay = useOverlay();
let app: vue.App;

const openContainer = () =>
  openDynamicContainer(overlay, Dialog, "modal", {
    title: "Edit",
    component: Dialog,
  });

async function closeShown(): Promise<void> {
  await vue.nextTick();
  defined(host.querySelector("button")).click();
  await vue.nextTick();
}

beforeEach(async () => {
  await engine.setupFrontendModules([
    {
      options: { public: {} },
      module: {
        setup(sdk) {
          sdk.registerComponent("DmsConfirmModal", Dialog);
          sdk.registerComponent("DmsPresenceEditModal", Dialog);
        },
      },
    },
  ]);
  vi.stubGlobal("markRaw", vue.markRaw);
  vi.stubGlobal("useOverlay", useOverlay);
  app = vue.createApp(OverlayProvider);
  app.mount(host);
});

afterEach(() => {
  app.unmount();
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

it.each([
  { name: "a confirm", open: () => useConfirm().confirm({ title: "Sure?" }) },
  {
    name: "a presence warning",
    open: () => usePresenceEditWarning().warnBeforeEdit([]),
  },
  { name: "a container", open: () => openContainer().result },
])("forgets $name once it is closed", async ({ open }) => {
  const answered = open();
  await closeShown();
  expect(await answered).toBe(true);
  expect(overlay.overlays).toHaveLength(0);
});

it("ignores a call on the handle of a closed container", async () => {
  const container = openContainer();
  await closeShown();
  await container.result;
  expect(() => {
    container.patch({ title: "Late" });
    container.close();
  }).not.toThrow();
});

it("forgets a container closed while it still waits for a menu to close", async () => {
  const menu = document.body.appendChild(document.createElement("div"));
  menu.setAttribute("role", "menu");
  const container = openContainer();
  container.close();
  expect(await container.result).toBeUndefined();
  expect(overlay.overlays).toHaveLength(0);
});
