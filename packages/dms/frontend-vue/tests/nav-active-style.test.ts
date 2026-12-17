// @vitest-environment jsdom
import {
  computed,
  createApp,
  defineComponent,
  h,
  nextTick,
  type App,
} from "vue";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { tv } from "../layers/dms-ui/app/entries/utils/tv";
import { MENU_STATUS_TEXT_CLASSES } from "#dms-core/app/utils/menu";
import type { DmsMenuItem } from "#dms-core/app/types/menu";
import appConfig from "../layers/dms-layout/app/app.config";
import CollapsedMenuItem from "../layers/dms-layout/app/components/navigation/CollapsedMenuItem.vue";
import { browserRuntime } from "./helpers/api-data-runtime";
import { defined } from "./helpers/defined";

/** The compound variants of Nuxt UI 4.13's navigation menu that the DMS ones follow and override. */
const NUXT_UI_NAVIGATION_MENU = tv({
  slots: {
    link: "group relative w-full flex items-center gap-1.5 font-medium text-sm before:absolute before:z-[-1] before:rounded-md",
    linkLeadingIcon: "shrink-0 size-5",
  },
  variants: {
    color: { primary: { link: "before:outline-primary/25" } },
    highlightColor: { primary: "" },
    variant: { pill: "", link: "" },
    orientation: {
      horizontal: { link: "px-2.5 py-1.5 before:inset-x-px before:inset-y-0" },
      vertical: {
        link: "flex-row px-2.5 py-1.5 before:inset-y-px before:inset-x-0",
      },
    },
    active: {
      true: {},
      false: { link: "text-muted", linkLeadingIcon: "text-dimmed" },
    },
    disabled: { true: { link: "cursor-not-allowed opacity-75" } },
    highlight: { true: "" },
    level: { true: "" },
  },
  compoundVariants: [
    {
      orientation: "horizontal",
      highlight: true,
      class: {
        link: "after:absolute after:-bottom-2 after:inset-x-2.5 after:block after:h-px after:rounded-full",
      },
    },
    {
      orientation: "vertical",
      highlight: true,
      level: true,
      class: {
        link: "after:absolute after:-start-1.5 after:inset-y-0.5 after:block after:w-px after:rounded-full",
      },
    },
    {
      disabled: false,
      active: false,
      variant: "pill",
      class: { link: "hover:text-highlighted hover:before:bg-elevated/50" },
    },
    {
      color: "primary",
      variant: "pill",
      active: true,
      class: {
        link: "text-primary",
        linkLeadingIcon: "text-primary group-data-[state=open]:text-primary",
      },
    },
    {
      variant: "pill",
      active: true,
      highlight: false,
      class: { link: "before:bg-elevated" },
    },
    {
      variant: "pill",
      active: true,
      highlight: true,
      disabled: false,
      class: { link: "hover:before:bg-elevated/50" },
    },
    {
      color: "primary",
      variant: "link",
      active: true,
      class: {
        link: "text-primary",
        linkLeadingIcon: "text-primary group-data-[state=open]:text-primary",
      },
    },
    {
      highlightColor: "primary",
      highlight: true,
      level: true,
      active: true,
      class: { link: "after:bg-primary" },
    },
  ],
  defaultVariants: { color: "primary", highlightColor: "primary" },
});

const ORIENTATIONS = ["horizontal", "vertical"] as const;
const VARIANTS = ["pill", "link"] as const;

function oneOf<T extends string>(values: readonly T[], value: string): T {
  const found = values.find((candidate) => candidate === value);
  if (found === undefined) {
    throw new Error(`${value} is not one of ${values.join(", ")}`);
  }
  return found;
}

type Narrowed<C> = Omit<C, "orientation" | "variant"> & {
  orientation?: (typeof ORIENTATIONS)[number];
  variant?: (typeof VARIANTS)[number];
};

function narrowed<C extends { orientation?: string; variant?: string }>(
  compound: C,
): Narrowed<C> {
  const { orientation, variant, ...rest } = compound;
  const result: Narrowed<C> = rest;
  if (orientation !== undefined) {
    result.orientation = oneOf(ORIENTATIONS, orientation);
  }
  if (variant !== undefined) result.variant = oneOf(VARIANTS, variant);
  return result;
}

const { slots, compoundVariants } = appConfig.ui.navigationMenu;

const menu = tv({
  extend: NUXT_UI_NAVIGATION_MENU,
  slots,
  compoundVariants: compoundVariants.map(narrowed),
});

const classesOf = (value: string) => value.split(/\s+/u);

describe("the active item of the vertical menu", () => {
  const active = menu({
    orientation: "vertical",
    variant: "pill",
    highlight: true,
    active: true,
    disabled: false,
  });

  it("reads the nav variables for its tint, its hover tint, its label and its ring, and keeps none of Nuxt UI's accent classes (fails when a compound runs before Nuxt UI's text-primary, or keeps before:bg-primary/10)", () => {
    const link = classesOf(active.link());
    expect(link).toEqual(
      expect.arrayContaining([
        "font-semibold",
        "text-(--dms-nav-active-text)",
        "before:bg-(--dms-nav-active-bg)",
        "before:inset-ring",
        "before:inset-ring-(--dms-nav-active-border)",
        "hover:before:bg-(--dms-nav-active-bg-hover)",
      ]),
    );
    for (const accent of [
      "text-primary",
      "before:bg-primary/10",
      "hover:before:bg-primary/15",
      "before:bg-elevated",
      "hover:before:bg-elevated/50",
    ])
      expect(link).not.toContain(accent);
  });

  it("gives its leading icon the same text variable, open or not (fails when the icon keeps text-primary)", () => {
    const icon = classesOf(active.linkLeadingIcon());
    expect(icon).toContain("text-(--dms-nav-active-text)");
    expect(icon).toContain(
      "group-data-[state=open]:text-(--dms-nav-active-text)",
    );
    expect(icon).not.toContain("text-primary");
  });

  it("reads the page's variables whether or not the item is highlighted, and takes the hover only when it is (fails when the hover tint is set for an item without highlight)", () => {
    const plain = classesOf(
      menu({
        orientation: "vertical",
        variant: "pill",
        highlight: false,
        active: true,
      }).link(),
    );
    expect(plain).toContain("before:bg-(--dms-nav-active-bg)");
    expect(plain).not.toContain("hover:before:bg-(--dms-nav-active-bg-hover)");
  });

  it("leaves an inactive item on the semantic muted text and elevated hover (fails when the nav variables are set on every item)", () => {
    const link = classesOf(
      menu({
        orientation: "vertical",
        variant: "pill",
        highlight: true,
        active: false,
        disabled: false,
      }).link(),
    );
    expect(link).toContain("text-muted");
    expect(link.join(" ")).not.toContain("--dms-nav-active");
  });
});

describe("the active item of the horizontal menu", () => {
  const horizontal = (variant: "pill" | "link") =>
    menu({ orientation: "horizontal", variant, active: true, disabled: false });

  it("reads the bar's variables for its tint, label, icon, underline and ring, and none of the vertical menu's (fails when the vertical compound applies to the bar, or the underline stays after:bg-primary)", () => {
    const pill = horizontal("pill");
    const link = classesOf(pill.link());
    expect(link).toEqual(
      expect.arrayContaining([
        "font-semibold",
        "text-(--dms-nav-bar-active-text)",
        "before:bg-(--dms-nav-bar-active-bg)",
        "before:inset-ring-(--dms-nav-bar-active-border)",
        "hover:before:bg-(--dms-nav-bar-active-bg-hover)",
        "after:bg-(--dms-nav-bar-active-underline)",
        "after:absolute",
        "after:h-0.5",
      ]),
    );
    expect(link.join(" ")).not.toContain("--dms-nav-active");
    for (const accent of [
      "text-primary",
      "after:bg-primary",
      "text-highlighted",
    ])
      expect(link).not.toContain(accent);
    const icon = classesOf(pill.linkLeadingIcon());
    expect(icon).toContain("text-(--dms-nav-bar-active-icon)");
    expect(icon).not.toContain("text-primary");
  });

  it("keeps the record sub-navigation's tab strip on its accent underline and highlighted label (fails when the bar's variables apply to variant link)", () => {
    const strip = horizontal("link");
    const link = classesOf(strip.link());
    expect(link).toEqual(
      expect.arrayContaining([
        "text-highlighted",
        "after:bg-primary",
        "after:inset-x-0",
        "font-semibold",
      ]),
    );
    expect(link.join(" ")).not.toContain("--dms-nav");
    expect(classesOf(strip.linkLeadingIcon())).toContain("text-primary");
  });
});

describe("the active item of the collapsed rail", () => {
  let app: App | undefined;
  let host: HTMLDivElement;

  beforeEach(() => {
    vi.stubGlobal("computed", computed);
    vi.stubGlobal("MENU_STATUS_TEXT_CLASSES", MENU_STATUS_TEXT_CLASSES);
    host = document.createElement("div");
    document.body.append(host);
  });

  afterEach(() => {
    app?.unmount();
    app = undefined;
    host.remove();
    vi.unstubAllGlobals();
  });

  async function mountItem(item: DmsMenuItem): Promise<HTMLElement> {
    app = createApp(CollapsedMenuItem, { item, isTopLevel: true });
    browserRuntime(app);
    app.component(
      "UTooltip",
      defineComponent(
        (_, { slots }) =>
          () =>
            h("span", slots.default?.()),
      ),
    );
    app.component(
      "UIcon",
      defineComponent(() => () => h("i")),
    );
    app.component(
      "UPopover",
      defineComponent(
        (_, { slots }) =>
          () =>
            h("span", slots.default?.()),
      ),
    );
    app.component(
      "DmsRowButton",
      defineComponent(
        (_, { slots }) =>
          () =>
            h("button", slots.default?.()),
      ),
    );
    app.mount(host);
    await nextTick();
    return defined(host.querySelector<HTMLElement>("a, div, button"));
  }

  it("draws the nav variables for the tint, the hover tint, the label and the ring of the active item (fails when the rail draws no active state)", async () => {
    const link = await mountItem({
      label: "Diagram",
      icon: "i-ph-tree",
      to: "/modules/database/diagram",
      active: true,
    });
    expect(link.classList).toContain("bg-(--dms-nav-active-bg)");
    expect(link.classList).toContain("hover:bg-(--dms-nav-active-bg-hover)");
    expect(link.classList).toContain("text-(--dms-nav-active-text)");
    expect(link.classList).toContain("inset-ring-(--dms-nav-active-border)");
    expect(link.classList).not.toContain("hover:bg-elevated");
  });

  it("keeps the elevated hover and no active class on an item that is not current (fails when every item takes the active variables)", async () => {
    const link = await mountItem({
      label: "Tables",
      icon: "i-ph-table",
      to: "/modules/database",
    });
    expect(link.classList).toContain("hover:bg-elevated");
    expect(link.className).not.toContain("--dms-nav-active");
  });

  it("marks a category whose page is current, which the rail draws as one button over a popover (fails when only a leaf of the rail can be active)", async () => {
    const category = await mountItem({
      label: "Sales",
      icon: "i-ph-receipt",
      children: [
        { label: "Quotes", to: "/quotes" },
        { label: "Orders", to: "/orders/123", active: true },
      ],
    });
    expect(category.tagName).toBe("BUTTON");
    expect(category.classList).toContain("bg-(--dms-nav-active-bg)");
    expect(category.classList).toContain("text-(--dms-nav-active-text)");
  });
});
