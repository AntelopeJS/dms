// @vitest-environment jsdom
import { ATOM_MARKERS } from "@antelopejs/dms-design";
import { describe, expect, it } from "vitest";
import appConfig from "../layers/dms-layout/app/app.config";
import { tv } from "../layers/dms-ui/app/entries/utils/tv";
import {
  ATOM_CLASS_PREFIX,
  ATOM_COLOR_CLASS_PREFIX,
  ATOM_LEADING_CLASS,
  ATOM_SQUARE_CLASS,
  ATOM_VARIANT_CLASS_PREFIX,
  atomAt,
} from "../layers/dms-ui/app/entries/utils/atoms";

const COLORS = ["primary", "neutral", "success"];
const FILLS = ["solid", "outline", "soft", "subtle", "ghost", "link", "none"];

const nuxtUiTheme = (slots: readonly string[]) => ({
  slots: Object.fromEntries(slots.map((slot) => [slot, ""])),
  variants: {
    color: Object.fromEntries(COLORS.map((color) => [color, ""])),
    variant: Object.fromEntries(FILLS.map((fill) => [fill, ""])),
    square: { true: "", false: "" },
    leading: { true: "", false: "" },
  },
  defaultVariants: { color: "primary", variant: "solid" },
});

function slotClasses(
  key: "button" | "badge" | "input" | "card",
  slot: "base" | "root",
  props: Record<string, string | boolean>,
): string {
  const theme = tv(nuxtUiTheme(["base", "root", "header", "body", "footer"]));
  const config: Parameters<typeof tv>[0] = {
    extend: theme,
    ...Object.fromEntries(Object.entries(appConfig.ui[key])),
  };
  const slots = tv(config)(props);
  const render = slot === "base" ? slots.base : slots.root;
  return render();
}

function markedBy(classes: string) {
  const element = document.createElement("div");
  element.className = classes;
  const inner = document.createElement("span");
  element.append(inner);
  return atomAt(inner)?.marks;
}

describe("a Nuxt UI atom drawn directly, through the layer's ui config", () => {
  it.each([
    [
      "button",
      "base",
      { color: "neutral", variant: "outline" },
      "neutral-outline",
    ],
    ["badge", "base", { color: "success", variant: "solid" }, "success-solid"],
  ] as const)(
    "names the %s and its colour and fill on its root (fails when an unmarked UButton or UBadge stays out of the reach preview)",
    (key, slot, props, variant) => {
      expect(markedBy(slotClasses(key, slot, props))).toEqual([
        { atom: key, variant },
      ]);
    },
  );

  it.each([
    ["input", "root"],
    ["card", "root"],
  ] as const)(
    "names the %s on its root (fails when an unmarked UInput or UCard stays out of the reach preview)",
    (key, slot) => {
      expect(markedBy(slotClasses(key, slot, {}))).toEqual([
        { atom: key, variant: "default" },
      ]);
    },
  );

  it("keeps the marker of a button whose fill comes from the defaults (fails when the variant class needs an explicit variant)", () => {
    expect(markedBy(slotClasses("button", "base", {}))).toEqual([
      { atom: "button", variant: "primary-solid" },
    ]);
  });

  it("names its colour, and whether it is icon-only or has a leading icon, which the settings' rules select (fails when a role's setting or the square or leading-icon exceptions match nothing)", () => {
    const button = slotClasses("button", "base", {
      color: "neutral",
      variant: "outline",
      square: true,
    }).split(" ");
    expect(button).toContain(`${ATOM_COLOR_CLASS_PREFIX}neutral`);
    expect(button).toContain(ATOM_SQUARE_CLASS);
    const field = slotClasses("input", "root", { leading: true }).split(" ");
    expect(field).toContain(ATOM_LEADING_CLASS);
  });

  it("uses the marker names the design system's rules select (fails when the layer and @antelopejs/dms-design drift apart)", () => {
    expect({
      atom: ATOM_CLASS_PREFIX,
      variant: ATOM_VARIANT_CLASS_PREFIX,
      color: ATOM_COLOR_CLASS_PREFIX,
      square: ATOM_SQUARE_CLASS,
      leading: ATOM_LEADING_CLASS,
    }).toEqual({
      atom: ATOM_MARKERS.atom,
      variant: ATOM_MARKERS.variant,
      color: ATOM_MARKERS.color,
      square: ATOM_MARKERS.square,
      leading: ATOM_MARKERS.leading,
    });
  });
});
