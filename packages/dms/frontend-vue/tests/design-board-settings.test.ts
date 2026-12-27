// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  isBoardControl,
  sectionAt,
  type DesignSection,
} from "../layers/dms-ui/app/entries/utils/designSections";
import type { DesignDocument } from "../layers/dms-ui/app/entries/utils/designSystem";
import { CANVAS_BLOCKS } from "./helpers/component-blocks";
import { flush } from "./helpers/mockup-runtime";
import { mountTab, type MountedTab } from "./helpers/mockup-mode-canvas";

const DESIGN = '[data-dms-mockup-mode-view="design"]';
const BOARD = `${DESIGN} [data-dms-design-board]`;
const SCROLLER = `${DESIGN} [data-dms-design-scroller]`;
const SECTION = `${DESIGN} [data-dms-design-section]`;
const OUTLINE = "[data-dms-design-board-outline]";
const FOLD = `${DESIGN} [data-dms-mockup-panel-close="left"]`;
const UNFOLD = `${DESIGN} [data-dms-mockup-panel-open="left"]`;
const LEVELS = `${DESIGN} [data-dms-design-level] [role="radio"]`;

/** Where the settings are laid out: the scroller's top, the first section's offset below it, and the room each section takes, in pixels. */
const SCROLLER_TOP = 100;
const FIRST_SECTION = 150;
const SECTION_HEIGHT = 400;
/** The sections of the simple level, in the order the settings draw them. */
const ORDER: DesignSection[] = [
  "logos",
  "colours",
  "typography",
  "shape",
  "style",
];

/** White on the primary fill in light: the Health panel reports its contrast and the primary card carries the mark. */
const WHITE_ON_PRIMARY: DesignDocument = {
  theme: {},
  tokens: {
    base: {},
    light: {
      ui: {
        "on-primary": {
          $type: "color",
          $value: { colorSpace: "srgb", components: [1, 1, 1], hex: "#ffffff" },
        },
      },
    },
    dark: {},
  },
};

let tab: MountedTab | undefined;

beforeEach(() => {
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(
    function (this: Element) {
      const scroller = this.closest("[data-dms-design-scroller]");
      if (this.matches("[data-dms-design-scroller]")) {
        return new DOMRect(0, SCROLLER_TOP, 320, 600);
      }
      if (scroller && this.hasAttribute("data-dms-design-section")) {
        const index = [
          ...scroller.querySelectorAll("[data-dms-design-section]"),
        ].indexOf(this);
        const top =
          SCROLLER_TOP +
          FIRST_SECTION +
          index * SECTION_HEIGHT -
          scroller.scrollTop;
        return new DOMRect(0, top, 320, 300);
      }
      return new DOMRect();
    },
  );
});

afterEach(() => {
  tab?.unmount();
  tab = undefined;
  vi.restoreAllMocks();
});

async function settle(): Promise<void> {
  for (let round = 0; round < 5; round += 1) await flush();
}

async function mountDesign(document?: DesignDocument): Promise<MountedTab> {
  tab = await mountTab("design", document, CANVAS_BLOCKS);
  return tab;
}

function required(mounted: MountedTab, selector: string): HTMLElement {
  const element = mounted.find(selector);
  if (!element) throw new Error(`no ${selector}`);
  return element;
}

/** Where the settings scroll to for `section`, or to their own top for none. */
const offsetOf = (section: DesignSection | undefined): number =>
  section === undefined
    ? 0
    : FIRST_SECTION + ORDER.indexOf(section) * SECTION_HEIGHT;

/** The offset the settings are scrolled to once `selector` of the board is clicked, with the settings scrolled to `from`. */
async function clickedAt(
  mounted: MountedTab,
  selector: string,
  from = 1700,
): Promise<number> {
  const scroller = required(mounted, SCROLLER);
  scroller.scrollTop = from;
  required(mounted, selector).click();
  await settle();
  return scroller.scrollTop;
}

describe("the section a region of the board opens", () => {
  function region(markup: string): Element {
    const host = document.createElement("div");
    host.innerHTML = markup;
    const target = host.querySelector("[data-target]");
    if (!target) throw new Error("no target");
    return target;
  }

  it("is that of the innermost region the click lands in, and none for the brand header, the gaps around the regions or a group the table does not name (fails when the outermost region wins, or a group is read as a property of the table)", () => {
    const table: Array<[string, DesignSection | undefined]> = [
      ["logos", "logos"],
      ["colours", "colours"],
      ["typography", "typography"],
      ["shape", "shape"],
      ["style", "style"],
      ["brand", undefined],
      ["constructor", undefined],
    ];
    for (const [group, section] of table) {
      const target = region(
        `<div data-dms-design-group="${group}"><i data-target></i></div>`,
      );
      expect(sectionAt(target), group).toBe(section);
    }
    expect(sectionAt(region("<div data-target></div>"))).toBeUndefined();
    expect(
      sectionAt(
        region(
          '<div data-dms-design-group="colours"><section data-dms-design-group="shape"><i data-target></i></section></div>',
        ),
      ),
    ).toBe("shape");
  });

  it("leaves a click on a button or a field to it, not on a label or a plain element", () => {
    expect(isBoardControl(region("<button><i data-target></i></button>"))).toBe(
      true,
    );
    expect(isBoardControl(region('<input data-target type="file" />'))).toBe(
      true,
    );
    expect(isBoardControl(region("<label><i data-target></i></label>"))).toBe(
      false,
    );
  });
});

describe("a click on the design system's board", () => {
  it("opens the settings at the section of the region clicked: a palette at Colours, the type sample at Typography, a logo at Logos, the shapes at Shape, and the brand header and the board around at the top (fails when every click scrolls to one section, or a region picks another's)", async () => {
    const mounted = await mountDesign();

    const clicks: Array<[string, DesignSection | undefined]> = [
      [`${BOARD} [data-dms-design-role-card="primary"]`, "colours"],
      [`${BOARD} [data-dms-design-group="typography"] header`, "typography"],
      [`${BOARD} [data-dms-design-logo-drop]`, "logos"],
      [`${BOARD} [data-dms-design-group="shape"]`, "shape"],
      [`${BOARD} [data-dms-design-group="style"]`, "style"],
      [`${BOARD} [data-dms-design-group="brand"]`, undefined],
      [BOARD, undefined],
    ];
    for (const [selector, section] of clicks) {
      expect(await clickedAt(mounted, selector), selector).toBe(
        offsetOf(section),
      );
    }
  });

  it("opens the settings at the type section for every card of the typography region, the scale across it included (fails when only one of its cards counts)", async () => {
    const mounted = await mountDesign();
    const cards = mounted.findAll(
      `${BOARD} [data-dms-design-group="typography"] > *`,
    );

    expect(cards.length).toBeGreaterThan(1);
    for (const card of cards) {
      const scroller = required(mounted, SCROLLER);
      scroller.scrollTop = 0;
      (card.firstElementChild ?? card).dispatchEvent(
        new MouseEvent("click", { bubbles: true }),
      );
      await settle();
      expect(scroller.scrollTop).toBe(offsetOf("typography"));
    }
  });

  it("jumps to the section again on a second click, whatever the settings were scrolled to since (fails when a click on the region already shown does nothing)", async () => {
    const mounted = await mountDesign();
    const palette = `${BOARD} [data-dms-design-role-card="primary"]`;

    expect(await clickedAt(mounted, palette)).toBe(offsetOf("colours"));
    expect(await clickedAt(mounted, palette, 0)).toBe(offsetOf("colours"));
  });

  it("unfolds the settings when they were folded, and scrolls them to the section once drawn (fails when a folded drawer stays folded, or the scroll runs before the settings exist)", async () => {
    const mounted = await mountDesign();
    required(mounted, FOLD).click();
    await settle();
    expect(mounted.find(SCROLLER)).toBeNull();

    required(mounted, `${BOARD} [data-dms-design-group="shape"]`).click();
    await settle();

    expect(required(mounted, SCROLLER).scrollTop).toBe(offsetOf("shape"));
  });

  it("brings Simple back for a section when Advanced is shown, which has none (fails when the click opens an Advanced list with nothing to scroll to)", async () => {
    const mounted = await mountDesign();
    mounted.findAll(LEVELS)[1]?.click();
    await settle();
    expect(mounted.find(SECTION)).toBeNull();

    required(mounted, `${BOARD} [data-dms-design-group="shape"]`).click();
    await settle();

    expect(required(mounted, SCROLLER).scrollTop).toBe(offsetOf("shape"));
  });

  it("opens the settings at their top for the brand header, and leaves Advanced as it is (fails when a click with no section forces Simple)", async () => {
    const mounted = await mountDesign();
    mounted.findAll(LEVELS)[1]?.click();
    await settle();

    required(mounted, `${BOARD} [data-dms-design-group="brand"]`).click();
    await settle();

    expect(mounted.find(SECTION)).toBeNull();
  });

  it("leaves a logo's file input its own click, which neither scrolls the settings nor is prevented (fails when the section click swallows the upload)", async () => {
    const mounted = await mountDesign();
    const scroller = required(mounted, SCROLLER);
    const input = required(
      mounted,
      `${BOARD} [data-dms-design-logo-drop] input[type="file"]`,
    );
    let isPrevented = true;
    input.addEventListener("click", (event) => {
      isPrevented = event.defaultPrevented;
    });

    scroller.scrollTop = 500;
    input.click();
    await settle();

    expect(isPrevented).toBe(false);
    expect(scroller.scrollTop).toBe(500);
  });

  it("leaves the Health mark of a role card its own click, which opens the Health panel and not the settings (fails when the section click scrolls the settings or the mark stops opening Health)", async () => {
    const mounted = await mountDesign(WHITE_ON_PRIMARY);
    const scroller = required(mounted, SCROLLER);
    scroller.scrollTop = 500;
    expect(mounted.find("[data-dms-mockup-health-panel]")).toBeNull();

    required(mounted, `${BOARD} [data-dms-design-health-mark]`).click();
    await settle();

    expect(mounted.find("[data-dms-mockup-health-panel]")).not.toBeNull();
    expect(scroller.scrollTop).toBe(500);
  });

  it("outlines the board from a click on it, as a selected card is, until the settings fold (fails when the board is outlined before any click, or stays outlined once the settings are folded and unfolded again)", async () => {
    const mounted = await mountDesign();
    expect(mounted.find(OUTLINE)).toBeNull();

    required(mounted, `${BOARD} [data-dms-design-group="shape"]`).click();
    await settle();
    expect(mounted.find(OUTLINE)).not.toBeNull();

    required(mounted, FOLD).click();
    await settle();
    expect(mounted.find(OUTLINE)).toBeNull();

    required(mounted, UNFOLD).click();
    await settle();
    expect(mounted.find(OUTLINE)).toBeNull();
  });

  it("drops the board's outline once a card of the canvas is selected (fails when the board and a card both read as selected)", async () => {
    const mounted = await mountDesign();
    required(mounted, `${BOARD} [data-dms-design-group="shape"]`).click();
    await settle();
    expect(mounted.find(OUTLINE)).not.toBeNull();

    required(mounted, `${DESIGN} [data-dms-component-card="buttons"]`).click();
    await settle();

    expect(mounted.find(OUTLINE)).toBeNull();
  });
});

describe("the keyboard on the board over a selected card", () => {
  it("leaves the Health mark its own Enter while a card is selected (fails when Enter opens Focus on that card in place of pressing the mark)", async () => {
    const mounted = await mountDesign(WHITE_ON_PRIMARY);
    required(
      mounted,
      '[data-dms-component-card="block:SearchToolbar"]',
    ).click();
    await settle();

    const enter = new KeyboardEvent("keydown", {
      key: "Enter",
      bubbles: true,
      cancelable: true,
    });
    required(mounted, `${BOARD} [data-dms-design-health-mark]`).dispatchEvent(
      enter,
    );
    await settle();

    expect(enter.defaultPrevented).toBe(false);
    expect(mounted.find("[data-dms-focus-view]")).toBeNull();
  });
});
