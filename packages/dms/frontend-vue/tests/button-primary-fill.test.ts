import { extendTailwindMerge } from "tailwind-merge";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { actionsTheme } from "../layers/dms-layout/app/theme/actions";
import { DMS_TW_MERGE_CONFIG } from "../layers/dms-ui/app/entries/utils/twMergeConfig";

const merge = extendTailwindMerge(DMS_TW_MERGE_CONFIG);

/** A condition of a compound, one value or a list, as a list. */
const Condition = z
  .union([z.string().transform((value) => [value]), z.array(z.string())])
  .optional();

/** The compounds that set classes for a colour, a variant and a size, which a marker compound, setting its classes by slot, is not. */
const Compound = z.object({
  color: Condition,
  variant: Condition,
  size: Condition,
  square: z.boolean().optional(),
  leading: z.boolean().optional(),
  trailing: z.boolean().optional(),
  class: z.string(),
});

const isOneOf = (condition: string[] | undefined, value: string) =>
  condition === undefined || condition.includes(value);

/** The classes a button of the DMS draws, as tailwind-variants resolves them: the base, then each compound that matches, in order, merged. */
const buttonClasses = (props: { color: string; variant: string }) =>
  merge(
    actionsTheme.button.slots.base,
    ...actionsTheme.button.compoundVariants.flatMap((compound) => {
      const { success, data } = Compound.safeParse(compound);
      return success &&
        isOneOf(data.color, props.color) &&
        isOneOf(data.variant, props.variant) &&
        isOneOf(data.size, "md") &&
        data.square !== true &&
        data.leading === undefined &&
        data.trailing === undefined
        ? [data.class]
        : [];
    }),
  ).split(/\s+/u);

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

describe("the pointer on the primary solid button", () => {
  const primary = buttonClasses({ color: "primary", variant: "solid" });

  it.each(["hover", "active"])(
    "%s shows the hover image over the fill, so a gradient, which hides the fill colour, still changes under the pointer (fails when only the fill colour changes)",
    (state) => {
      expect(primary).toContain(
        `${state}:bg-(image:--dms-accent-fill-hover-image)`,
      );
      expect(primary).toContain(`${state}:bg-(--dms-accent-fill-hover)`);
    },
  );

  it.each(["disabled", "aria-disabled"])(
    "%s keeps the fill's own image, so a disabled gradient button does not lighten under the pointer (fails when the hover image is not reset)",
    (state) => {
      expect(primary).toContain(`${state}:bg-(image:--dms-accent-fill-image)`);
    },
  );

  it("sets no hover image on a secondary solid button, which has no image to lighten (fails when the hover image leaks to every solid button)", () => {
    expect(
      buttonClasses({ color: "secondary", variant: "solid" }).filter((name) =>
        name.includes("fill-hover-image"),
      ),
    ).toEqual([]);
  });
});
