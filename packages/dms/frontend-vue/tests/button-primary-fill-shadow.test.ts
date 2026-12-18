import { describe, expect, it } from "vitest";
import { actionsTheme } from "../layers/dms-layout/app/theme/actions";
import { tv } from "../layers/dms-ui/app/build/utils/tv";

const buttonClasses = (props: { color: string; variant: string }) =>
  tv(actionsTheme.button)({ size: "md", ...props })
    .base()
    .split(/\s+/u);

const shadowClasses = (classes: readonly string[]) =>
  classes.filter((name) => name.startsWith("shadow-("));

describe("the shadow of a button", () => {
  it("is the one the primary fill sets for the primary solid button, so a glow reaches the pixels; fails when the flat control shadow, which every boxed button sets, comes last and replaces it", () => {
    expect(
      shadowClasses(buttonClasses({ color: "primary", variant: "solid" })),
    ).toEqual(["shadow-(--dms-accent-fill-shadow)"]);
  });

  it.each(["outline", "soft", "subtle"])(
    "stays the flat control shadow for a primary %s button, which the primary fill never reaches (fails when the fill's shadow leaks to every primary button)",
    (variant) => {
      expect(
        shadowClasses(buttonClasses({ color: "primary", variant })),
      ).toEqual(["shadow-(--dms-control-shadow-flat)"]);
    },
  );

  it("stays the flat control shadow for a secondary solid button (fails when the fill's shadow leaks to every solid button)", () => {
    expect(
      shadowClasses(buttonClasses({ color: "secondary", variant: "solid" })),
    ).toEqual(["shadow-(--dms-control-shadow-flat)"]);
  });
});
