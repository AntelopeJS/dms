// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  computed,
  createApp,
  defineComponent,
  h,
  nextTick,
  ref,
  type App,
  type Component,
  type FunctionalComponent,
  type VNode,
} from "vue";
import ComponentsInspector from "../layers/dms-ui/app/entries/components/block-preview/design-system/components/ComponentsInspector";
import ComponentPlaces from "../layers/dms-ui/app/entries/components/block-preview/design-system/components/ComponentPlaces";
import ProjectCardBody from "../layers/dms-ui/app/entries/components/block-preview/design-system/components/ProjectCardBody";
import DesignComposer from "../layers/dms-ui/app/entries/components/block-preview/design-system/DesignComposer";
import { COMPONENTS_PROJECT } from "../layers/dms-ui/app/entries/composables/block-preview/componentsProject";
import { useCodeUsages } from "../layers/dms-ui/app/entries/composables/block-preview/useCodeUsages";
import {
  type MockupPlace,
  useMockupGoTo,
} from "../layers/dms-ui/app/entries/composables/block-preview/useMockupGoTo";
import en from "../layers/dms-ui/app/entries/i18n/locales/ui-en-GB.json";
import fr from "../layers/dms-ui/app/entries/i18n/locales/ui-fr-FR.json";
import type { JsonValue } from "../layers/dms-core/app/types/json";
import type { AtomUsage } from "../layers/dms-ui/app/entries/utils/mockupAtomUsage";
import type { MockupMode } from "../layers/dms-ui/app/entries/utils/mockupModes";
import type { MockupSpecDocument } from "../layers/dms-ui/app/entries/utils/mockupSpec";
import { UButton, UIcon } from "./helpers/mockup-runtime";
import { UCollapsible } from "./helpers/mockup-ui-stand-ins";
import { buildCanvasCards } from "../layers/dms-ui/app/entries/utils/designComposition";

const UTextarea: FunctionalComponent<
  { modelValue?: string },
  ["update:modelValue"]
> = (props, { emit, attrs }) =>
  h("textarea", {
    ...attrs,
    value: props.modelValue,
    onInput: (event: Event) => {
      if (event.target instanceof HTMLTextAreaElement) {
        emit("update:modelValue", event.target.value);
      }
    },
  });
UTextarea.props = ["modelValue"];
UTextarea.emits = ["update:modelValue"];

let app: App | undefined;
let host: HTMLElement;

async function mount(
  render: () => VNode,
  provided?: [symbol, unknown],
): Promise<void> {
  host = document.createElement("div");
  document.body.append(host);
  app = createApp({ render });
  app.component("UButton", UButton);
  app.component("UIcon", UIcon);
  app.component("UCollapsible", UCollapsible);
  app.component("UTextarea", UTextarea);
  if (provided) app.provide(...provided);
  app.mount(host);
  await nextTick();
}

const find = (selector: string): HTMLElement => {
  const found = host.querySelector<HTMLElement>(selector);
  if (!found) throw new Error(`nothing matches ${selector}`);
  return found;
};

beforeEach(() => {
  vi.stubGlobal("useI18n", () => ({
    t: (key: string, values?: Record<string, string | number>) =>
      values ? `${key} ${JSON.stringify(values)}` : key,
  }));
  vi.stubGlobal("useTranslation", () => ({
    processI18n: (text: string) => text,
  }));
});

afterEach(() => {
  app?.unmount();
  host.remove();
  vi.unstubAllGlobals();
});

const PLACE: AtomUsage = {
  kind: "mockup",
  atom: "button",
  variant: "neutral-ghost",
  page: "orders",
  pageTitle: "Orders",
  block: "orders-table",
  blockType: "TableView",
  pointer: "/pages/1/tree/0",
};

const LINE: AtomUsage = {
  kind: "code",
  atom: "button",
  variant: "neutral-ghost",
  file: "frontend-vue/app/components/Card.vue",
  line: 12,
};

describe("Used in", () => {
  it("counts pages and lines of code, goes to a place of the mockup, and names a line of code without a way there (fails when a line of code offers a Go to)", async () => {
    const goTo = vi.fn();
    await mount(() =>
      h(ComponentPlaces, { usages: [PLACE, PLACE, LINE], onGoTo: goTo }),
    );

    const summaryButton = find("[data-dms-component-places-summary]");
    const summary = summaryButton.textContent;
    expect(summary).toContain('used_pages {"count":1}');
    expect(summary).toContain('in_code {"count":1}');
    summaryButton.click();
    await nextTick();
    expect(host.querySelectorAll("[data-dms-component-go-to]")).toHaveLength(2);
    expect(find("[data-dms-component-code-line]").textContent).toContain(
      "frontend-vue/app/components/Card.vue:12",
    );

    find("[data-dms-component-go-to]").click();
    expect(goTo).toHaveBeenCalledWith(PLACE);
  });
});

describe("the agent composer", () => {
  it("sends on Enter, keeps Shift+Enter and a composition for the text, and clears on a new subject (fails when Shift+Enter or an IME confirm sends)", async () => {
    const sent: string[] = [];
    const subject = ref("Neutral, ghost buttons");
    await mount(() =>
      h(DesignComposer, {
        subject: subject.value,
        onSend: (text: string) => sent.push(text),
      }),
    );
    const input = find("[data-dms-composer-input]");
    if (!(input instanceof HTMLTextAreaElement)) throw new Error("no textarea");
    const type = async (text: string) => {
      input.value = text;
      input.dispatchEvent(new Event("input"));
      await nextTick();
    };
    const press = (init: KeyboardEventInit) =>
      input.dispatchEvent(
        new KeyboardEvent("keydown", {
          key: "Enter",
          cancelable: true,
          ...init,
        }),
      );

    expect(find("[data-dms-composer-send]").hasAttribute("disabled")).toBe(
      true,
    );
    await type("  Rounder  ");
    press({ shiftKey: true });
    press({ isComposing: true });
    expect(sent).toEqual([]);
    press({});
    expect(sent).toEqual(["Rounder"]);

    await type("Flatter");
    subject.value = "Card";
    await nextTick();
    await nextTick();
    expect(input.value).toBe("");
  });
});

describe("To create", () => {
  it("lists each sketch of the mockup with a way to it and its conversion, and says so when there is none (fails when Go to or Convert selects the card instead)", async () => {
    const goTo = vi.fn<(place: MockupPlace) => void>();
    const convert = vi.fn<(pointer: string) => void>();
    const selected = vi.fn();
    const sketches = ref([
      {
        page: "home",
        pageTitle: "Home",
        pointer: "/pages/0/tree/2",
        label: "Loyalty banner",
      },
    ]);
    await mount(
      () =>
        h("div", { onClick: selected }, [
          h(ProjectCardBody, { id: "to_create" }),
        ]),
      [COMPONENTS_PROJECT, { sketches, goTo, convert }],
    );

    expect(find("[data-dms-design-to-create]").textContent).toContain(
      "Loyalty banner",
    );
    find("[data-dms-design-to-create-go-to]").click();
    expect(goTo).toHaveBeenCalledWith(sketches.value[0]);
    find("[data-dms-design-to-create-convert]").click();
    expect(convert).toHaveBeenCalledWith("/pages/0/tree/2");
    expect(selected).not.toHaveBeenCalled();

    sketches.value = [];
    await nextTick();
    expect(host.textContent).toContain("to_create_empty");
  });
});

describe("Go to", () => {
  it("opens the page, then selects the block once that page is shown (fails when the selection is set before the page switch drops it)", async () => {
    const pageIndex = ref(0);
    const selection = ref<string>();
    const mode = ref<MockupMode>("components");
    const spec = ref<MockupSpecDocument>({ version: 1, pages: [] });
    const openPage = vi.fn();
    let goTo: ((place: MockupPlace) => void) | undefined;
    await mount(() => {
      goTo ??= useMockupGoTo({
        mode,
        openPage,
        pageIndex: computed(() => pageIndex.value),
        spec,
        selection,
      });
      return h("div");
    });

    goTo?.({ page: "orders", pointer: "/pages/1/tree/0" });
    expect(mode.value).toBe("pages");
    expect(openPage).toHaveBeenCalledWith("orders");
    expect(selection.value).toBeUndefined();

    pageIndex.value = 1;
    await nextTick();
    expect(selection.value).toBe("/pages/1/tree/0");
  });
});

describe("usages from code in the editor", () => {
  it("asks the dev server when the mode opens and when the window takes the focus back while open (fails when an edit made in another window is never counted)", async () => {
    const isOpen = ref(false);
    let answer: JsonValue = { usages: [] };
    const asked = vi.fn((_url: string) => Promise.resolve(answer));
    let usages: Readonly<{ value: readonly AtomUsage[] }> | undefined;
    const Reader = defineComponent({
      setup() {
        usages = useCodeUsages(asked, isOpen);
        return () => h("div");
      },
    });
    await mount(() => h(Reader));
    window.dispatchEvent(new Event("focus"));
    expect(asked).not.toHaveBeenCalled();

    isOpen.value = true;
    await nextTick();
    expect(asked).toHaveBeenCalledWith("/api/mockup-design/usages");

    answer = {
      usages: [
        { atom: "button", variant: "primary-default", file: "a.vue", line: 3 },
      ],
    };
    window.dispatchEvent(new Event("focus"));
    await vi.waitFor(() => expect(usages?.value).toHaveLength(1));
    expect(asked).toHaveBeenCalledTimes(2);
  });
});

describe("a refused write in the Components mode", () => {
  it("says the design system was not written, and why, as the Design system mode does (fails when a stale tab's write is dropped silently)", async () => {
    const status = ref<"ready" | "failed">("ready");
    const design = {
      status,
      problem: ref<string>(),
      last: ref(),
      isEditable: ref(true),
      snapshot: ref(),
    };
    const Inspector: Component = ComponentsInspector;
    await mount(() =>
      h(Inspector, {
        cards: buildCanvasCards([], []),
        design,
        tuning: { settings: ref({}), catalog: () => ({}) },
        selected: undefined,
        usages: [],
        offscreen: 0,
      }),
    );

    status.value = "failed";
    design.problem.value = "design/ changed since it was read";
    await nextTick();

    const line = find("[data-dms-design-status]");
    expect(line.getAttribute("role")).toBe("status");
    expect(line.textContent).toContain("write_failed");
    expect(line.textContent).toContain("design/ changed since it was read");
  });

  it("names a written atom setting in words (fails when the status prints the bare key of the atom change)", () => {
    expect(en.dms.mockup.design_system.change_atom).toBeTypeOf("string");
    expect(fr.dms.mockup.design_system.change_atom).toBeTypeOf("string");
  });
});
