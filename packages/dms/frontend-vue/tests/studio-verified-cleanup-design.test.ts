// @vitest-environment jsdom
import {
  computed,
  createApp,
  h,
  nextTick,
  ref,
  shallowRef,
  type App,
  type FunctionalComponent,
} from "vue";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import ComponentCard from "../layers/dms-ui/app/entries/components/block-preview/design-system/components/ComponentCard";
import ProjectCompositionGrid from "../layers/dms-ui/app/entries/components/block-preview/design-system/components/ProjectCompositionGrid";
import { COMPONENTS_PROJECT } from "../layers/dms-ui/app/entries/composables/block-preview/componentsProject";
import { buildCanvasCards } from "../layers/dms-ui/app/entries/utils/designComposition";
import type { ProjectComposition } from "../layers/dms-ui/app/entries/utils/projectCompositions";
import { defined } from "./helpers/defined";
import { CANVAS_BLOCKS } from "./helpers/component-blocks";
import {
  canvasDriver,
  openComponents,
  settle as settleComponents,
} from "./helpers/components-focus";
import { stubObservers } from "./helpers/fake-observers";
import { fakeDesign, holdWrites } from "./helpers/mockup-design-backend";
import { designModeDriver } from "./helpers/mockup-design-mode";
import {
  mockupState,
  mountViewer,
  stubMockupRuntime,
  UButton,
  UIcon,
  type MountedViewer,
} from "./helpers/mockup-runtime";

let app: App | undefined;
let host: HTMLDivElement | undefined;
let viewer: MountedViewer | undefined;

const flush = async () => {
  for (let i = 0; i < 6; i++) await nextTick();
};

afterEach(() => {
  app?.unmount();
  app = undefined;
  host?.remove();
  host = undefined;
  viewer?.unmount();
  viewer = undefined;
  document.body.replaceChildren();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const AtomStub = (name: string): FunctionalComponent<{ title?: string }> => {
  const fn: FunctionalComponent<{ title?: string }> = (props, { slots }) =>
    h("div", { "data-drawn-atom": name }, [props.title, slots.default?.()]);
  fn.props = ["title"];
  return fn;
};

const SAMPLE_COMPOSITION: ProjectComposition = {
  name: "summary-card",
  description: "Summary",
  props: {},
  atoms: ["DmsCardPanel"],
  tree: {
    component: "DmsCardPanel",
    props: { title: "Monthly total" },
    children: [],
  },
  usedIn: [{ mockup: "crm", places: 2 }],
};

describe("S04-1: canvas card frame and composition rendering", () => {
  beforeEach(() => {
    stubObservers();
    vi.stubGlobal("computed", computed);
    vi.stubGlobal("ref", ref);
    vi.stubGlobal("useI18n", () => ({
      t: (key: string) => key,
    }));
    vi.stubGlobal("resolveDmsComponent", AtomStub);
  });

  it("renders ComponentCard and ProjectCompositionGrid with shared frame markup, selection, reach tint, and composition output", async () => {
    const cards = buildCanvasCards(CANVAS_BLOCKS, []);
    const projectCard = defined(cards.list.find((c) => c.lane === "project"));
    const onSelectCard = vi.fn();
    const onSelectComp = vi.fn();

    host = document.createElement("div");
    document.body.append(host);
    app = createApp({
      render: () =>
        h("div", [
          h(ComponentCard, {
            card: projectCard,
            pages: 3,
            variant: undefined,
            focusedCell: undefined,
            isSelected: true,
            reach: { kind: "card" },
            onSelect: onSelectCard,
          }),
          h(ProjectCompositionGrid, {
            compositions: [
              SAMPLE_COMPOSITION,
              {
                ...SAMPLE_COMPOSITION,
                name: "broken-card",
                tree: undefined,
                invalid: "Bad JSON",
              },
            ],
            reach: new Map<string, { kind: "card" }>([
              ["composition:summary-card", { kind: "card" }],
            ]),
            selected: "summary-card",
            onSelect: onSelectComp,
          }),
        ]),
    });
    app.component("UIcon", UIcon);
    app.component("UButton", UButton);
    app.provide(COMPONENTS_PROJECT, {
      compositions: shallowRef([SAMPLE_COMPOSITION]),
      placesOf: () => [],
      usedOf: () => 2,
      select: vi.fn(),
      sketches: computed(() => []),
      goTo: vi.fn(),
      convert: vi.fn(),
      compose: vi.fn(),
    });
    app.mount(host);
    await flush();

    const cardsRendered = host.querySelectorAll("[data-dms-component-card]");
    expect(cardsRendered).toHaveLength(3);
    expect(cardsRendered[0]?.hasAttribute("data-selected")).toBe(true);
    expect(cardsRendered[0]?.hasAttribute("data-reached")).toBe(true);
    expect(
      cardsRendered[0]?.querySelector("[data-dms-component-card-frame]"),
    ).not.toBeNull();
    expect(
      cardsRendered[0]?.querySelector("[data-dms-component-card-body]"),
    ).not.toBeNull();

    const compCard = defined(
      host.querySelector<HTMLElement>(
        '[data-dms-project-composition="summary-card"]',
      ),
    );
    expect(compCard.hasAttribute("data-selected")).toBe(true);
    expect(compCard.hasAttribute("data-reached")).toBe(true);
    expect(
      compCard.querySelector("[data-drawn-atom='DmsCardPanel']")?.textContent,
    ).toBe("Monthly total");
    expect(
      host.querySelector('[data-dms-project-composition="broken-card"]')
        ?.textContent,
    ).toContain("Bad JSON");

    compCard.click();
    expect(onSelectComp).toHaveBeenCalledWith("summary-card");
  });
});

describe("S04-1: FocusComposition renders project compositions", () => {
  it("draws a project composition in Focus", async () => {
    ({ viewer } = await openComponents({ focus: "composition:tier-pill" }));
    const driver = canvasDriver(() => defined(viewer));
    await settleComponents();

    expect(driver.center()).toBe("composition:tier-pill");
    const focusNode = defined(
      driver.find('[data-dms-focus-node="composition:tier-pill"]'),
    );
    expect(focusNode.querySelector("[data-dms-design-surface]")).not.toBeNull();
  });
});

describe("R02-4: DesignPresetSlider coalesces rapid preset commits", () => {
  it("runs only the newest preset queued while a write is in flight", async () => {
    stubObservers();
    const design = fakeDesign();
    design.systems = [{ name: "default", platform: true, seq: 1 }];
    const runtime = stubMockupRuntime({ design });
    viewer = await mountViewer();
    await viewer.publish("state", mockupState());
    await viewer.say({ type: "ready" });
    const driver = designModeDriver(() => defined(viewer).host);
    await driver.settle();
    await driver.openDesign();

    const release = holdWrites(runtime.design);
    const preset = (choice: string) =>
      defined(driver.find(`[data-dms-design-radius="${choice}"]`));

    preset("none").click();
    preset("medium").click();
    preset("large").click();
    await driver.settle();

    release();
    await driver.settle();
    await driver.settle();

    expect(
      runtime.design.writes.map((write) => write.phrases?.[0]?.values?.to),
    ).toEqual([0, 8]);
  });
});
