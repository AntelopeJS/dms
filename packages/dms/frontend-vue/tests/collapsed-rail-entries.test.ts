// @vitest-environment jsdom
import { createApp, defineComponent, h, type App } from "vue";
import type { NavigationMenuItem } from "@nuxt/ui";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import CollapsedMenuItem from "../layers/dms-layout/app/components/navigation/CollapsedMenuItem.vue";
import NavigationMenu from "../layers/dms-layout/app/components/navigation/NavigationMenu.vue";
import RowButton from "../layers/dms-ui/app/components/row-button/RowButton.vue";
import { browserRuntime } from "./helpers/api-data-runtime";
import {
  flush,
  shopNavigation,
  stubMenuRuntime,
} from "./helpers/mockup-sidebar";
import { mockupMenu } from "../layers/dms-layout/app/entries/components/layout/mockupMenu";

let app: App | undefined;
let host: HTMLDivElement;

/** Draws a popover's or a collapsible's trigger and its content in place, both open. */
const Opened = defineComponent(
  (_, { slots }) =>
    () =>
      h("div", [slots.default?.({ open: true }), slots.content?.()]),
);

async function mountRail(
  items: NavigationMenuItem[] | NavigationMenuItem[][],
): Promise<void> {
  app = createApp(NavigationMenu, { items, collapsed: true });
  browserRuntime(app);
  app.component("DmsCollapsedMenuItem", CollapsedMenuItem);
  app.component("DmsRowButton", RowButton);
  app.component("UPopover", Opened);
  app.component("UCollapsible", Opened);
  app.component("UTooltip", Opened);
  for (const name of ["UIcon", "UAvatar", "UChip", "UNavigationMenu"])
    app.component(
      name,
      defineComponent(() => () => h("i")),
    );
  app.mount(host);
  await flush();
}

const linked = (): (string | null)[] =>
  [...host.querySelectorAll("a")].map((link) => link.getAttribute("href"));

beforeEach(() => {
  stubMenuRuntime();
  host = document.createElement("div");
  document.body.append(host);
});

afterEach(() => {
  app?.unmount();
  app = undefined;
  host.remove();
  vi.unstubAllGlobals();
});

it("links a page that holds other pages, at the top of the rail and nested, and marks it once when it is current", async () => {
  await mountRail([
    {
      label: "Projects",
      to: "/projects",
      children: [
        {
          label: "Archive",
          to: "/projects/archive",
          active: true,
          children: [{ label: "2025", to: "/projects/archive/2025" }],
        },
      ],
    },
  ]);

  expect(linked()).toEqual([
    "/projects",
    "/projects/archive",
    "/projects/archive/2025",
  ]);
  const marked = [...host.querySelectorAll("li li a, li li button")].filter(
    (row) => row.classList.contains("bg-(--dms-nav-active-bg)"),
  );
  expect(marked.map((row) => row.getAttribute("href"))).toEqual([
    "/projects/archive",
  ]);
});

it("names each icon of the rail for a screen reader, a page and a group alike", async () => {
  await mountRail([
    { label: "Orders", to: "/orders" },
    { label: "Sales", children: [{ label: "Weekly", to: "/sales/weekly" }] },
  ]);

  const icons = [
    ...host.querySelectorAll("nav > ul > li > div > :is(a, button)"),
  ];
  expect(
    icons.map(
      (icon) => icon.getAttribute("aria-label") ?? icon.textContent?.trim(),
    ),
  ).toEqual(["Orders", "Sales"]);
});

it("picks a page of a mockup, whose entries select instead of linking", async () => {
  const select = vi.fn();
  const { groups } = mockupMenu(shopNavigation(false), {
    defaultSection: "Pages",
    emptySection: "Empty",
    select,
  });
  await mountRail(groups);

  host.querySelectorAll<HTMLElement>("button").forEach((row) => row.click());
  expect(select.mock.calls).toEqual([["home"], ["orders"]]);
});
