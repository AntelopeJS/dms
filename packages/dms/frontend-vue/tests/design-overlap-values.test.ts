import { describe, expect, it } from "vitest";
import { shownDesignValue } from "../layers/dms-ui/app/entries/utils/designOverlap";

const swatches = (palette: string) =>
  palette === "violet" ? "#8e51ff" : undefined;

describe("an overlap's values as a person reads them", () => {
  it("shows a colour role as its palette's name with its swatch (fails when a role reads as JSON)", () => {
    expect(shownDesignValue("/theme/roles/info", "violet", swatches)).toEqual({
      text: "violet",
      swatch: "#8e51ff",
    });
    expect(shownDesignValue("/theme/roles/info", "seed", swatches)).toEqual({
      text: "seed",
    });
  });

  it("shows text without quotes, a dimension in its unit, a colour token with its swatch and a font stack as a list (fails when a token reads as JSON)", () => {
    expect(shownDesignValue("/vision", "Warm and calm", swatches)).toEqual({
      text: "Warm and calm",
    });
    expect(
      shownDesignValue(
        "/tokens/base/ui/radius",
        { $type: "dimension", $value: { value: 0.5, unit: "rem" } },
        swatches,
      ),
    ).toEqual({ text: "0.5rem" });
    expect(
      shownDesignValue(
        "/tokens/base/color/accent",
        {
          $type: "color",
          $value: { colorSpace: "srgb", components: [1, 0, 0.5] },
        },
        swatches,
      ),
    ).toEqual({ text: "#ff0080", swatch: "#ff0080" });
    expect(
      shownDesignValue(
        "/tokens/base/font/sans",
        { $type: "fontFamily", $value: ["Fraunces", "serif"] },
        swatches,
      ),
    ).toEqual({ text: "Fraunces, serif" });
  });

  it("shows a group by its keys, and nothing for a value not set", () => {
    expect(
      shownDesignValue("/theme/$extensions/foo", { bar: 1 }, swatches),
    ).toEqual({ text: "bar: 1" });
    expect(shownDesignValue("/theme/roles/info", null, swatches)).toBe(
      undefined,
    );
  });
});
