// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  measureSteps,
  readMetrics,
  showsNoLabel,
  tunedPart,
} from "../layers/dms-ui/app/entries/utils/tunerMeasure";

function draw(html: string): HTMLElement {
  const host = document.createElement("div");
  host.innerHTML = html;
  document.body.append(host);
  const root = host.firstElementChild;
  if (!(root instanceof HTMLElement)) throw new Error("nothing drawn");
  return root;
}

afterEach(() => {
  document.body.replaceChildren();
});

describe("the part of an instance the Tuner measures", () => {
  it("is the `<input>` of a field, inside the wrapper the field's root is (fails when the Tuner reads the wrapper, which has no padding, no text and no corner)", () => {
    const field = draw(
      '<div data-slot="root"><input data-slot="base" placeholder="Search"><span data-slot="leading"></span></div>',
    );

    expect(tunedPart(field).tagName).toBe("INPUT");
  });

  it("is the root of a button, which is its own base (fails when the Tuner reads the button's label or icon instead)", () => {
    const button = draw(
      '<button data-slot="base"><span data-slot="leadingIcon"></span><span data-slot="label">Add</span></button>',
    );

    expect(tunedPart(button)).toBe(button);
  });

  it("is the root of an atom that marks no slot (fails when an atom without slots measures nothing)", () => {
    const pill = draw('<span class="pill"><span>Paid</span></span>');

    expect(tunedPart(pill)).toBe(pill);
  });
});

describe("whether an instance shows no label", () => {
  it("says a field shows one, its placeholder or its value (fails when an empty `<input>` is taken for an icon-only button)", () => {
    const input = draw('<input placeholder="Search">');

    expect(showsNoLabel(input)).toBe(false);
  });

  it("says a button with only an icon shows none, and one with text shows one (fails when every button keeps its square size)", () => {
    const iconOnly = draw('<button><span class="icon"></span></button>');
    const labelled = draw("<button><span>Add</span></button>");

    expect(showsNoLabel(iconOnly)).toBe(true);
    expect(showsNoLabel(labelled)).toBe(false);
  });
});

describe("what the Tuner reads of an instance", () => {
  it("reads the inline pad on the side with no icon (fails when a search field's leading icon is read as its padding)", () => {
    const input = draw(
      '<input style="padding-left: 40px; padding-right: 12px; font-size: 13px">',
    );

    expect(readMetrics(input).padX).toBe(12);
    expect(readMetrics(input).text).toBe(13);
  });
});

describe("the corner steps the Tuner places its slider on", () => {
  it("measures 2xl as four radius units, as rounded-2xl draws (fails when the step reads --radius-2xl, which no stylesheet declares, and every 2xl corner reads 0)", () => {
    const element = draw("<div></div>");
    const asked: string[] = [];
    vi.spyOn(window, "getComputedStyle").mockImplementation((probe) => {
      const corner = probe instanceof HTMLElement ? probe.style.cssText : "";
      asked.push(corner);
      return document.createElement("div").style;
    });
    measureSteps(element, "radius", ["xl", "2xl"]);
    vi.restoreAllMocks();
    expect(asked[0]).toContain("var(--radius-xl)");
    expect(asked[1]).toContain("calc(var(--ui-radius) * 4)");
    expect(asked[1]).not.toContain("--radius-2xl");
  });
});
