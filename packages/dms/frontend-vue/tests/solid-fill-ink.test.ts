import { describe, expect, it } from "vitest";
import { actionsTheme } from "../layers/dms-layout/app/theme/actions";

const ROLES = ["secondary", "success", "info", "warning", "error"];

describe("the label of a solid button", () => {
  it.each(ROLES)(
    "draws in the ink the design system chose for %s, --ui-on-<role> (fails when a solid fill keeps a fixed ink the contrast check never saw)",
    (role) => {
      const compound = actionsTheme.button.compoundVariants.find(
        (variant) =>
          "color" in variant &&
          variant.color === role &&
          variant.variant === "solid",
      );
      expect(compound?.class).toContain(`text-(--ui-on-${role})`);
    },
  );
});
