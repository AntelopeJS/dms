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
import ProjectCardBody from "../layers/dms-ui/app/entries/components/block-preview/design-system/components/ProjectCardBody";
import {
  COMPONENTS_PROJECT,
  type ComponentsProject,
} from "../layers/dms-ui/app/entries/composables/block-preview/componentsProject";
import { findReach } from "../layers/dms-ui/app/entries/composables/block-preview/componentsReach";
import {
  componentKey,
  selectionOfKey,
} from "../layers/dms-ui/app/entries/composables/block-preview/useComponentsCanvas";
import { compositionPlaces } from "../layers/dms-ui/app/entries/utils/mockupAtomUsage";
import type { MockupSpecDocument } from "../layers/dms-ui/app/entries/utils/mockupSpec";
import {
  parseProjectCompositions,
  type ProjectComposition,
} from "../layers/dms-ui/app/entries/utils/projectCompositions";
import { UButton, UIcon } from "./helpers/mockup-runtime";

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

function project(list: readonly ProjectComposition[]) {
  const compositions = shallowRef(list);
  const selected = ref<string>();
  return {
    compositions,
    placesOf: (name: string) => compositionPlaces(SHOP, name),
    elsewhereOf: (name: string) =>
      compositions.value
        .find((entry) => entry.name === name)
        ?.usedIn.filter(({ mockup }) => mockup !== "shop") ?? [],
    selected: computed(() => selected.value),
    select: vi.fn((name: string) => (selected.value = name)),
    sketches: computed(() => []),
    goTo: vi.fn(),
  };
}

beforeEach(() => {
  vi.stubGlobal("useI18n", () => ({
    t: (key: string, values?: Record<string, string | number>) =>
      values ? `${key} ${JSON.stringify(values)}` : key,
  }));
  vi.stubGlobal("resolveDmsComponent", Atom);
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

describe("the project compositions card", () => {
  it("lists loyalty-banner with its props, its live preview, used in 5 places across mockups, the open mockup's 2 with the component that builds them and a way to each, the other mockup named, and selects it on a click (fails when the lane stays an empty state while design/components has one)", async () => {
    const shop = project([BANNER]);
    const host = await mount(shop);

    const entry = host.querySelector<HTMLElement>(
      '[data-dms-project-composition="loyalty-banner"]',
    );
    expect(entry?.textContent).toContain("loyalty-banner");
    expect(entry?.textContent).toContain(BANNER.description);
    expect(host.textContent).not.toContain("compositions_empty");
    expect(
      host.querySelector("[data-dms-project-composition-prop]")?.textContent,
    ).toContain("title");
    expect(
      host.querySelector("[data-dms-project-composition-sample]")?.textContent,
    ).toContain("Loyal customers");
    expect(
      host.querySelector("[data-dms-project-composition-used]")?.textContent,
    ).toContain('composition_used {"count":5}');
    expect(
      host.querySelector("[data-dms-project-composition-elsewhere]")
        ?.textContent,
    ).toContain("crm (3)");
    expect(entry?.textContent).toContain('{"component":"LoyaltyBanner"}');

    const goTos = host.querySelectorAll<HTMLElement>(
      "[data-dms-project-composition-go-to]",
    );
    expect(goTos).toHaveLength(2);
    goTos[1]?.click();
    expect(shop.goTo).toHaveBeenCalledWith(
      expect.objectContaining({ page: "orders" }),
    );
    expect(shop.select).not.toHaveBeenCalled();

    entry?.click();
    await nextTick();
    expect(shop.select).toHaveBeenCalledWith("loyalty-banner");
    expect(entry?.getAttribute("aria-current")).toBe("true");
  });

  it("names at most three other mockups in the lane, then how many more (fails when a composition used in many mockups floods its entry)", async () => {
    const many = {
      ...BANNER,
      usedIn: ["a", "b", "c", "d", "e"].map((mockup) => ({
        mockup,
        places: 1,
      })),
    };
    const host = await mount(project([many]));

    expect(
      host.querySelector("[data-dms-project-composition-elsewhere]")
        ?.textContent,
    ).toBe(
      'dms.mockup.design_system.composition_also_in {"mockups":"a (1), b (1), c (1)"} dms.mockup.design_system.composition_more_mockups {"count":2}',
    );
  });

  it("keeps the empty state only while the project has no composition, and says why one does not read (fails when a broken file is dropped)", async () => {
    const shop = project([]);
    const host = await mount(shop);
    expect(host.textContent).toContain("compositions_empty");

    shop.compositions.value = [
      {
        name: "broken",
        props: {},
        atoms: [],
        invalid: "is not JSON",
        usedIn: [],
      },
    ];
    await nextTick();
    expect(host.textContent).not.toContain("compositions_empty");
    expect(
      host.querySelector("[data-dms-project-composition-invalid]")?.textContent,
    ).toContain("is not JSON");
  });

  it("is reached as a whole by a change to one of its atoms, never by a pad around that atom (fails when a composition gets an atom halo)", async () => {
    const host = await mount(project([BANNER]));
    const card = document.createElement("article");
    card.dataset.dmsComponentCard = "compositions";
    const body = document.createElement("div");
    body.dataset.dmsComponentCardBody = "";
    card.append(body);
    body.append(host);
    const world = document.createElement("div");
    world.append(card);
    document.body.append(world);

    const { cards, rects } = findReach(world, (atom) => atom === "card");
    expect(cards.get("compositions")?.kind).toBe("card");
    expect(rects).toHaveLength(1);
    expect(findReach(world, () => false).cards.size).toBe(0);
    world.remove();
  });
});

describe("a selected composition in the URL", () => {
  it("names the composition after its card and reads it back; a name that is no composition name selects the card alone (fails when a reload loses the composition)", () => {
    const selection = { card: "compositions", composition: "loyalty-banner" };
    expect(componentKey(selection)).toBe("compositions/loyalty-banner");
    expect(selectionOfKey("compositions/loyalty-banner")).toEqual(selection);
    expect(selectionOfKey("compositions/../x")).toEqual({
      card: "compositions",
    });
  });
});
