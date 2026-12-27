// @vitest-environment jsdom
/**
 * A tab's shortcut opens it as a click does: a disabled tab stays closed, and
 * leaving a panel with unsaved changes asks first.
 *
 * @packageDocumentation
 */
import * as vue from "vue";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { defineShortcuts } from "@nuxt/ui/runtime/composables/defineShortcuts.js";
import { AxeOrientation } from "../layers/dms-core/app/types/orientation";
import { Color } from "../layers/dms-core/app/types/color";
import { Size } from "../layers/dms-core/app/types/size";
import type { TabProps } from "../layers/dms-ui/app/composables/tab/types/props";
import {
  registerUnsavedChanges,
  resetUnsavedChanges,
} from "../layers/dms-ui/app/entries/composables/unsaved-changes/registry";
import { browserRuntime } from "./helpers/api-data-runtime";
import { stubBlockRuntime } from "./helpers/block-runtime";

const ITEMS: TabProps["items"] = [
  { label: "Files", slot: "files", shortcut: "f" },
  { label: "Components", slot: "components", shortcut: "c" },
  { label: "Archive", slot: "archive", shortcut: "a", disabled: true },
];

let app: vue.App;
let runtime: ReturnType<typeof browserRuntime>;
let host: HTMLElement;

const Tabs = vue.defineComponent({
  props: { modelValue: { type: String, default: "" } },
  setup: (props) => () => vue.h("div", { role: "tabpanel" }, props.modelValue),
});

const panel = () => host.querySelector('[role="tabpanel"]');

async function press(letter: string): Promise<void> {
  window.dispatchEvent(
    new KeyboardEvent("keydown", {
      key: letter.toUpperCase(),
      code: `Key${letter.toUpperCase()}`,
      shiftKey: true,
    }),
  );
  await new Promise((resolve) => setTimeout(resolve));
}

beforeEach(async () => {
  await stubBlockRuntime(vi.fn().mockResolvedValue(null));
  for (const [name, value] of Object.entries({
    AxeOrientation,
    Color,
    Size,
    defineShortcuts,
    useI18n: () => ({ locale: vue.ref("en-US"), t: String }),
  }))
    vi.stubGlobal(name, value);
  const { default: Tab } =
    await import("../layers/dms-ui/app/components/tab/TabBlock.vue");
  app = vue.createApp({
    render: () =>
      vue.h(Tab, { items: ITEMS, componentId: "tabs", pageId: "page" }),
  });
  app.component("UTabs", Tabs);
  runtime = browserRuntime(app);
  host = document.body.appendChild(document.createElement("div"));
  app.mount(host);
  await vue.nextTick();
});

afterEach(() => {
  app.unmount();
  runtime.scope.stop();
  host.remove();
  resetUnsavedChanges();
  vi.unstubAllGlobals();
});

it("opens the tab, unless it is disabled", async () => {
  await press("c");
  expect(panel()?.textContent).toBe("1");
  await press("a");
  expect(panel()?.textContent).toBe("1");
});

it.each([
  { leaves: false, open: "0" },
  { leaves: true, open: "1" },
])(
  "asks before it discards unsaved changes (leaves: $leaves)",
  async ({ leaves, open }) => {
    const prompt = vi.fn().mockResolvedValue(leaves);
    registerUnsavedChanges({ isDirty: () => true, element: panel }, prompt);
    await press("c");
    expect(prompt).toHaveBeenCalledOnce();
    expect(panel()?.textContent).toBe(open);
  },
);
