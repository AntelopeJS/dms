// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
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
import type { JsonValue } from "../layers/dms-core/app/types/json";
import ProjectCardBody from "../layers/dms-ui/app/entries/components/block-preview/design-system/components/ProjectCardBody";
import ProjectCompositionGrid from "../layers/dms-ui/app/entries/components/block-preview/design-system/components/ProjectCompositionGrid";
import {
  COMPONENTS_PROJECT,
  type ComponentsProject,
} from "../layers/dms-ui/app/entries/composables/block-preview/componentsProject";
import { useProjectCompositions } from "../layers/dms-ui/app/entries/composables/block-preview/useProjectCompositions";
import { findReach } from "../layers/dms-ui/app/entries/composables/block-preview/componentsReach";
import {
  componentKey,
  selectionCard,
  selectionOfCard,
  selectionOfKey,
} from "../layers/dms-ui/app/entries/composables/block-preview/useComponentsCanvas";
import { compositionMarks } from "../layers/dms-ui/app/entries/utils/compositionMarks";
import { compositionPlaces } from "../layers/dms-ui/app/entries/utils/mockupAtomUsage";
import type { MockupSpecDocument } from "../layers/dms-ui/app/entries/utils/mockupSpec";
import {
  parseProjectCompositions,
  type ProjectComposition,
} from "../layers/dms-ui/app/entries/utils/projectCompositions";
import { stubObservers } from "./helpers/fake-observers";
import { UButton, UIcon } from "./helpers/mockup-runtime";
import { buildCanvasCards } from "../layers/dms-ui/app/entries/utils/designComposition";
import { CANVAS_BLOCKS } from "./helpers/component-blocks";

const CARDS = buildCanvasCards(CANVAS_BLOCKS, []);

const BANNER: ProjectComposition = {
  name: "loyalty-banner",
  description: "The loyalty programme, tier by tier",
  props: { title: { default: "Loyal customers" } },
  atoms: ["DmsCardPanel", "DmsSectionHeader"],
  tree: {
    component: "DmsCardPanel",
    children: [
      { component: "DmsSectionHeader", props: { title: "Loyal customers" } },
    ],
  },
  usedIn: [
    { mockup: "crm", places: 3 },
    { mockup: "shop", places: 2 },
  ],
};

const banner = (id?: string) => ({
  type: "Composition",
  ...(id && { id }),
  options: {
    uses: "loyalty-banner",
    builtBy: { component: "LoyaltyBanner" },
  },
});

const SHOP: MockupSpecDocument = {
  version: 1,
  pages: [
    {
      id: "customers",
      title: "Customers",
      tree: [banner("loyalty-banner"), { type: "TableView" }],
    },
    {
      id: "orders",
      title: "Orders",
      tree: [{ type: "Grid", children: [banner()] }],
    },
    {
      id: "products",
      title: "Products",
      tree: [
        { type: "Composition", options: { tree: BANNER.tree ?? null } },
        { type: "Composition", options: { uses: "promo-strip" } },
      ],
    },
  ],
};

const Atom = (name: string): FunctionalComponent<{ title?: string }> => {
  const atom: FunctionalComponent<{ title?: string }> = (props, { slots }) =>
    h(
      "div",
      { "data-dms-atom": name === "DmsCardPanel" ? "card" : undefined },
      [props.title, slots.default?.()],
    );
  atom.props = ["title"];
  return atom;
};

let app: App | undefined;
let mounted: HTMLElement | undefined;

async function mount(project: ComponentsProject): Promise<HTMLElement> {
  const root = document.createElement("div");
  mounted = root;
  document.body.append(root);
  app = createApp({
    render: () => h(ProjectCardBody, { id: "compositions" }),
  });
  app.component("UButton", UButton);
  app.component("UIcon", UIcon);
  app.provide(COMPONENTS_PROJECT, project);
  app.mount(root);
  await nextTick();
  return root;
}

async function mountGrid(props: {
  compositions: readonly ProjectComposition[];
  onSelect: (name: string) => void;
}): Promise<HTMLElement> {
  const root = document.createElement("div");
  mounted = root;
  document.body.append(root);
  app = createApp({
    render: () =>
      h(ProjectCompositionGrid, {
        ...props,
        reach: undefined,
        selected: undefined,
        usedOf: (composition: ProjectComposition) =>
          composition.usedIn.reduce((sum, entry) => sum + entry.places, 0),
      }),
  });
  app.component("UIcon", UIcon);
  app.mount(root);
  await nextTick();
  return root;
}

function project(list: readonly ProjectComposition[]) {
  const compositions = shallowRef(list);
  const selected = ref<string>();
  return {
    compositions,
    placesOf: (name: string) => compositionPlaces(SHOP, name),
    usedOf: (composition: ProjectComposition) =>
      composition.usedIn.reduce((sum, entry) => sum + entry.places, 0),
    elsewhereOf: (name: string) =>
      compositions.value
        .find((entry) => entry.name === name)
        ?.usedIn.filter(({ mockup }) => mockup !== "shop") ?? [],
    selected: computed(() => selected.value),
    select: vi.fn((name: string) => (selected.value = name)),
    sketches: computed(() => []),
    goTo: vi.fn(),
    convert: vi.fn(),
    compose: vi.fn(),
  };
}

beforeEach(() => {
  vi.stubGlobal("useI18n", () => ({
    t: (key: string, values?: Record<string, string | number>) =>
      values ? `${key} ${JSON.stringify(values)}` : key,
  }));
  vi.stubGlobal("resolveDmsComponent", Atom);
  stubObservers();
});

afterEach(() => {
  app?.unmount();
  app = undefined;
  mounted?.remove();
  vi.unstubAllGlobals();
});

describe("where the mockup uses a named composition", () => {
  it("finds each Composition that uses it, nested ones included, with the component that builds it, and no other (fails when an own tree or another composition's use counts)", () => {
    expect(compositionPlaces(SHOP, "loyalty-banner")).toEqual([
      {
        page: "customers",
        pageTitle: "Customers",
        pointer: "/pages/0/tree/0",
        builtBy: "LoyaltyBanner",
      },
      {
        page: "orders",
        pageTitle: "Orders",
        pointer: "/pages/1/tree/0/children/0",
        builtBy: "LoyaltyBanner",
      },
    ]);
  });

  it("reads the list the server answers and refuses another shape (fails when a malformed answer empties the lane)", () => {
    expect(parseProjectCompositions({ compositions: [BANNER] })).toEqual([
      BANNER,
    ]);
    expect(parseProjectCompositions({ compositions: "none" })).toBe(undefined);
  });

  it("reads each composition on its own: a reason past the editor's bound is shortened and an entry of another shape is listed broken by its name, beside the others (fails when one bad entry empties the lane)", () => {
    const long = {
      name: "zz-many-titles",
      props: {},
      atoms: [],
      invalid: "x".repeat(5000),
      usedIn: [],
    };
    const listed = parseProjectCompositions({
      compositions: [BANNER, long, { name: "odd", props: "none" }, 42],
    });

    expect(listed?.map(({ name }) => name)).toEqual([
      "loyalty-banner",
      "zz-many-titles",
      "odd",
    ]);
    expect(listed?.[1]?.invalid?.length).toBeLessThan(2100);
    expect(listed?.[2]?.invalid).toBeTruthy();
  });

  it("lists the broken compositions after the valid ones, each side in the server's order (fails when a broken entry heads the lane)", () => {
    const broken = { ...BANNER, name: "aa-broken", invalid: "is not JSON" };
    const later = { ...BANNER, name: "zz-banner" };

    expect(
      parseProjectCompositions({
        compositions: [broken, BANNER, { name: "ab-odd" }, later],
      })?.map(({ name }) => name),
    ).toEqual(["loyalty-banner", "zz-banner", "aa-broken", "ab-odd"]);
  });
});

describe("the project's compositions read again", () => {
  it("keeps the last list when an older read answers after it (fails when the last answer wins whatever its age)", async () => {
    const answers: ((value: JsonValue) => void)[] = [];
    let listed: ReturnType<typeof useProjectCompositions> | undefined;
    const reader = createApp({
      setup() {
        listed = useProjectCompositions(
          () => new Promise((resolve) => answers.push(resolve)),
          ref(true),
        );
        return () => null;
      },
    });
    reader.mount(document.createElement("div"));
    const reread = listed?.read();
    answers[1]?.({ compositions: [{ name: "one" }, { name: "two" }] });
    await reread;
    expect(listed?.list.value).toHaveLength(2);

    answers[0]?.({ compositions: [{ name: "one" }] });
    await new Promise((resolve) => setTimeout(resolve));

    expect(listed?.list.value.map(({ name }) => name)).toEqual(["one", "two"]);
    reader.unmount();
  });
});

describe("the project's compositions on the canvas", () => {
  const names = (host: HTMLElement) =>
    [...host.querySelectorAll("[data-dms-component-card]")].map((card) =>
      card.getAttribute("data-dms-component-card"),
    );

  it("gives each composition a card of its own in the order listed, its name and its uses above it, its composition drawn whole, and selects it on a click (fails when the compositions stay one card)", async () => {
    const select = vi.fn();
    const broken = { ...BANNER, name: "zz-broken", invalid: "is not JSON" };
    const host = await mountGrid({
      compositions: [BANNER, broken],
      onSelect: select,
    });

    expect(names(host)).toEqual([
      "composition:loyalty-banner",
      "composition:zz-broken",
    ]);
    const label = host.querySelector("[data-dms-canvas-label]")?.textContent;
    expect(label).toContain("loyalty-banner");
    expect(label).toContain("5×");
    expect(
      host.querySelector("[data-dms-project-composition-sample]")?.textContent,
    ).toContain("Loyal customers");

    host
      .querySelector<HTMLElement>('[data-dms-project-composition="zz-broken"]')
      ?.click();
    expect(select).toHaveBeenCalledWith("zz-broken");
  });

  it("carries its name tile beside its label, the whole name in its tooltip, for the canvas to show one or the other by zoom, in a body that grows to its composition and never clips it to a set height (fails when a card has no tile to fall back on, a clamped name cannot be read whole, or a tall composition is cut)", async () => {
    const host = await mountGrid({ compositions: [BANNER], onSelect: vi.fn() });

    const tile = host.querySelector("[data-dms-canvas-tile]");
    expect(tile?.textContent).toContain("loyalty-banner");
    expect(tile?.getAttribute("title")).toBe("loyalty-banner");
    expect(host.querySelectorAll("[data-dms-canvas-label]")).toHaveLength(1);
    const body = host.querySelector("[data-dms-component-card-body]");
    expect(body?.className).not.toMatch(/(^|\s)(max-)?h-\[/);
  });

  it("is reached whole by a change to an atom its tree draws, drawn or not, and counted among the reached rects (fails when an undrawn or tiled composition is missed)", () => {
    const world = document.createElement("div");
    const card = document.createElement("article");
    card.dataset.dmsComponentCard = "composition:loyalty-banner";
    const body = document.createElement("div");
    body.dataset.dmsComponentCardBody = "";
    card.append(body);
    world.append(card);
    const marksOf = (name: string) =>
      name === "loyalty-banner" ? compositionMarks(BANNER.tree) : [];

    const reached = findReach(world, (atom) => atom === "card", marksOf);
    expect(reached.cards.get("composition:loyalty-banner")).toEqual({
      kind: "card",
    });
    expect(reached.rects).toHaveLength(1);
    expect(
      findReach(world, (atom) => atom === "badge", marksOf).cards.size,
    ).toBe(0);
  });

  it("keeps the empty state while the project has no composition (fails when the lane shows nothing)", async () => {
    const host = await mount(project([]));
    expect(host.textContent).toContain("compositions_empty");
  });
});

describe("a composition's card and the canvas selection", () => {
  it("maps a composition's card to its selection and back, for the keyboard walk and the camera (fails when the walk selects a card the canvas has not)", () => {
    expect(selectionOfCard("composition:loyalty-banner")).toEqual({
      card: "compositions",
      composition: "loyalty-banner",
    });
    expect(selectionOfCard("buttons")).toEqual({ card: "buttons" });
    expect(
      selectionCard({ card: "compositions", composition: "loyalty-banner" }),
    ).toBe("composition:loyalty-banner");
    expect(selectionCard({ card: "buttons" })).toBe("buttons");
  });
});

describe("a selected composition in the URL", () => {
  it("names the composition after its card and reads it back; a name that is no composition name selects the card alone (fails when a reload loses the composition)", () => {
    const selection = { card: "compositions", composition: "loyalty-banner" };
    expect(componentKey(selection)).toBe("compositions/loyalty-banner");
    expect(selectionOfKey("compositions/loyalty-banner", CARDS)).toEqual(
      selection,
    );
    expect(selectionOfKey("compositions/../x", CARDS)).toEqual({
      card: "compositions",
    });
  });
});
