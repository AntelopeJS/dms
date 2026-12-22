// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import type { MockupPageState } from "../layers/dms-ui/app/entries/utils/mockup";
import {
  layoutIsolation,
  SECTION_GAP,
  TITLES_ROOM,
  type OverviewFrame,
} from "../layers/dms-ui/app/entries/utils/mockupOverview";
import {
  ARROW_LABEL_MAX_SCALE,
  overviewArrows,
  type OverviewArrow,
} from "../layers/dms-ui/app/entries/utils/mockupOverviewArrows";
import {
  layoutOverview,
  OVERVIEW_GROUPINGS,
  type OverviewGrouping,
} from "../layers/dms-ui/app/entries/utils/mockupOverviewGrouping";
import { overviewSectionKey } from "../layers/dms-ui/app/entries/utils/mockupOverviewSections";
import { pageExits } from "../layers/dms-ui/app/entries/utils/mockupPageExits";
import { CRM_CATEGORIES, crmPages } from "./helpers/crm-mockup";
import { defined } from "./helpers/defined";
import { mockupPage } from "./helpers/mockup-runtime";

/** Heights as real pages have them: none alike in a row, some three screens tall. */
const unevenHeight = (id: string) => 700 + ((id.length * 397) % 1900);

const localize = (label: string) =>
  label === "$dms.table.new_row" ? "New entry" : label;

function lay(grouping: OverviewGrouping, pages: MockupPageState[]) {
  const exits = new Map(pages.map((page) => [page.id, pageExits(page)]));
  const layout = layoutOverview(grouping, {
    pages,
    categories: CRM_CATEGORIES,
    modules: [],
    exits,
    heightOf: unevenHeight,
  });
  return {
    ...layout,
    exits,
    arrows: overviewArrows(layout.frames, pages, { exits, localize }),
  };
}

type Box = OverviewFrame["rect"];

const overlaps = (a: Box, b: Box) =>
  a.x < b.x + b.width &&
  b.x < a.x + a.width &&
  a.y < b.y + b.height &&
  b.y < a.y + a.height;

/** The parts of an arrow, each as the box from its start to its end, without thickness. */
const partsOf = ({ points }: OverviewArrow): Box[] =>
  points.slice(1).map((end, index) => {
    const start = defined(points[index]);
    return {
      x: Math.min(start.x, end.x),
      y: Math.min(start.y, end.y),
      width: Math.abs(end.x - start.x),
      height: Math.abs(end.y - start.y),
    };
  });

const isOnEdge = ({ x, y, width, height }: Box, at: { x: number; y: number }) =>
  at.x > x && at.x < x + width && (at.y === y || at.y === y + height);

/** What is wrong with the way the arrows run between the frames, one line a fault. */
function routeFaults(
  frames: readonly OverviewFrame[],
  arrows: readonly OverviewArrow[],
): string[] {
  const rects = new Map(frames.map(({ id, rect }) => [id, rect]));
  return arrows.flatMap((arrow) => {
    const name = `${arrow.from}>${arrow.to}`;
    const parts = partsOf(arrow);
    const start = arrow.points[0];
    const end = arrow.points.at(-1);
    return [
      ...(start &&
      end &&
      isOnEdge(defined(rects.get(arrow.from)), start) &&
      isOnEdge(defined(rects.get(arrow.to)), end)
        ? []
        : [`${name} does not join its pages`]),
      ...(parts.every(({ width, height }) => width === 0 || height === 0)
        ? []
        : [`${name} runs aslant`]),
      ...frames
        .filter(({ rect }) => parts.some((part) => overlaps(part, rect)))
        .map(({ id }) => `${name} crosses ${id}`),
    ];
  });
}

describe("the Overview grouped by domain", () => {
  it("puts each object in one column of its section's zone, its list, its record, then its forms (fails when the pages keep the spec's order, where New comes before the record, or when a form gets a column of its own)", () => {
    const { frames, labels } = lay("domain", crmPages());
    const rects = new Map(frames.map(({ id, rect }) => [id, rect]));

    const zones = Object.fromEntries(
      labels.map(({ label, pages }) => [
        overviewSectionKey(label) || "default",
        [...Map.groupBy(pages, (id) => rects.get(id)?.x)]
          .sort(([left], [right]) => (left ?? 0) - (right ?? 0))
          .map(([, column]) =>
            column
              .sort((a, b) => (rects.get(a)?.y ?? 0) - (rects.get(b)?.y ?? 0))
              .join(" "),
          ),
      ]),
    );

    expect(zones).toEqual({
      default: ["dashboard"],
      sales: [
        "leads lead lead-new lead-edit",
        "quotes quote quote-new quote-edit",
        "orders order",
      ],
      customers: [
        "customers customer customer-new customer-edit",
        "contacts contact contact-new",
      ],
      billing: ["invoices invoice invoice-edit", "payments payment"],
      service: ["tickets ticket ticket-new ticket-edit", "planning"],
    });
  });

  it("keeps the zones apart, each around its own pages (fails when two zones overlap or a page sits outside its zone)", () => {
    const { frames, labels } = lay("domain", crmPages());
    const zones = labels.map(({ zone }) => defined(zone));

    for (const [index, zone] of zones.entries()) {
      expect(
        zones.slice(index + 1).some((other) => overlaps(zone, other)),
      ).toBe(false);
      expect(
        frames.filter(({ rect }) => overlaps(rect, zone)).map(({ id }) => id),
      ).toEqual(labels[index]?.pages);
    }
  });

  it("puts a page the menu leaves out, with no parent, under the list whose rows open it, not under an earlier page that links to it (fails when it is left in a column of its own or goes to the first link)", () => {
    const table = (page: string) => ({
      type: "TableView",
      options: {
        rowActions: {
          custom: [
            {
              label: "Open",
              isDefault: true,
              target: { type: "page", url: `/studio/shop?page=${page}` },
            },
          ],
        },
      },
    });
    const { labels, frames } = lay("domain", [
      mockupPage({ id: "home", links: ["order"] }),
      mockupPage({ id: "orders", links: ["order"], tree: [table("order")] }),
      mockupPage({ id: "order", menu: false }),
    ]);

    expect(labels.map(({ pages }) => pages)).toEqual([
      ["home", "orders", "order"],
    ]);
    const xOf = (id: string) => frames.find((frame) => frame.id === id)?.rect.x;
    expect(xOf("order")).toBe(xOf("orders"));
    expect(xOf("order")).not.toBe(xOf("home"));
  });
});

describe.each(OVERVIEW_GROUPINGS)(
  "the arrows of a mockup of 28 pages by %s",
  (grouping) => {
    it("run at right angles from page to page and cross no other page, in the whole layout and with any page in Focus (fails when an arrow cuts through a page, runs aslant or stops short of an end)", () => {
      const pages = crmPages();
      const { frames, arrows, exits } = lay(grouping, pages);

      expect(frames).toHaveLength(28);
      expect(arrows).toHaveLength(30);
      expect(routeFaults(frames, arrows)).toEqual([]);
      for (const { id } of pages) {
        const focused = layoutIsolation(id, frames, arrows);
        expect(
          routeFaults(focused, overviewArrows(focused, pages, { exits })),
        ).toEqual([]);
      }
    });

    it("never run along one another when they share no page (fails when two arrows get one lane and read as one)", () => {
      const { arrows } = lay(grouping, crmPages());
      const along = (a: Box, b: Box) =>
        (a.width > 0 &&
          b.width > 0 &&
          a.y === b.y &&
          a.x < b.x + b.width &&
          b.x < a.x + a.width) ||
        (a.height > 0 &&
          b.height > 0 &&
          a.x === b.x &&
          a.y < b.y + b.height &&
          b.y < a.y + a.height);

      const merged = arrows.flatMap((arrow, index) =>
        arrows
          .slice(index + 1)
          .filter(
            (other) =>
              ![other.from, other.to].some((id) =>
                [arrow.from, arrow.to].includes(id),
              ) &&
              partsOf(arrow).some((part) =>
                partsOf(other).some((otherPart) => along(part, otherPart)),
              ),
          )
          .map(
            (other) => `${arrow.from}>${arrow.to} ${other.from}>${other.to}`,
          ),
      );

      expect(merged).toEqual([]);
    });

    it("carry the label of the button that makes them, clear of every page, every title and one another, and none when a row's click does (fails when a row's click shows its action, a button's arrow shows nothing, or a label sits in the narrow room beside a page)", () => {
      const { arrows, frames, labels: headers } = lay(grouping, crmPages());
      const labels = Object.fromEntries(
        arrows.map(({ from, to, label }) => [
          [from, to].sort().join(" "),
          label?.text,
        ]),
      );

      expect(labels).toMatchObject({
        "customer-new lead": "Qualify",
        "lead quote-new": "Create quote",
        "order quote": "Turn into order",
        "invoice quote": "Invoice it",
        "order ticket": "Plan installation",
        "customer quote-new": "New quote",
        "customer ticket": "Open customer",
        "invoice payment": "Record payment",
        "dashboard invoices": "Chase payments",
        "dashboard quote": "Quote to sign",
        "planning ticket-new": "Add a visit",
        "lead lead-edit": "Edit",
        "lead-new leads": "New entry",
      });
      expect(labels).toHaveProperty(["lead leads"], undefined);
      expect(labels).toHaveProperty(["order orders"], undefined);

      const boxes = arrows.flatMap(({ label }) => {
        if (!label) return [];
        const width = (label.text.length * 7 + 20) * ARROW_LABEL_MAX_SCALE;
        const height = 22 * ARROW_LABEL_MAX_SCALE;
        return [
          {
            name: label.text,
            x: label.at.x - width / 2,
            y: label.at.y - height / 2,
            width,
            height,
          },
        ];
      });
      const headed = TITLES_ROOM + SECTION_GAP;
      const titled = [
        ...frames.map(({ id, rect }) => ({
          id,
          ...rect,
          y: rect.y - TITLES_ROOM,
          height: rect.height + TITLES_ROOM,
        })),
        ...headers.map(({ label, x, y, width }) => ({
          id: `the header of ${overviewSectionKey(label)}`,
          x,
          y: y - headed,
          width,
          height: headed,
        })),
      ];
      expect(
        boxes.flatMap((box) =>
          titled
            .filter((frame) => overlaps(frame, box))
            .map(({ id }) => `${box.name} covers ${id}`),
        ),
      ).toEqual([]);
      expect(
        boxes.flatMap((box, index) =>
          boxes
            .slice(index + 1)
            .filter((other) => overlaps(other, box))
            .map(({ name }) => `${box.name} covers ${name}`),
        ),
      ).toEqual([]);
    });
  },
);

describe("the buttons of a page", () => {
  const url = (page: string) => `/studio/shop?page=${page}`;
  const custom = (label: string, page: string, isDefault = false) => ({
    label,
    isDefault,
    target: { type: "page", url: url(page) },
  });
  const buttonsOf = (options: MockupPageState["tree"][number]["options"]) => {
    const tree = [{ type: "TableView", options }];
    return Object.fromEntries(pageExits({ tree }).buttons);
  };

  it("leave out the action a row's click runs, the default custom one before Edit and Details, and hold every action when a row takes no click (fails when the click's action is taken for a button, or a button for the click)", () => {
    const table = {
      rowActions: {
        add: { isEnabled: true, label: "Add an order" },
        edit: true,
        details: false,
        custom: [custom("Print", "print"), custom("Open", "order", true)],
      },
      formPages: { new: url("order-new"), edit: url("order-edit"), view: "" },
    };

    expect(buttonsOf(table)).toEqual({
      "order-new": ["Add an order"],
      "order-edit": ["$dms.button.edit"],
      print: ["Print"],
    });
    expect(buttonsOf({ ...table, rowClick: "none" })).toMatchObject({
      order: ["Open"],
    });
  });

  it("hold a sketch's link by its words, but not the entries of a list, which are data (fails when a row's customer name is shown as a button)", () => {
    const sketch = (html: string) => ({ type: "sketch", options: { html } });
    const exits = pageExits({
      tree: [
        sketch(`<p><a href="${url("quote")}">Create  a quote</a></p>`),
        sketch(
          `<table><tr><td><a href="${url("lead")}">Marie Dupont</a></td></tr></table>`,
        ),
        sketch(
          `<a href="${url("card")}">Fix the invoice</a><a href="${url("card")}">Call Globex</a>`,
        ),
      ],
    });

    expect(Object.fromEntries(exits.buttons)).toEqual({
      quote: ["Create a quote"],
    });
    expect(exits.rows).toEqual(new Set(["lead", "card"]));
  });
});
