import { describe, expect, it } from "vitest";
import {
  contrastRatio,
  onFill,
} from "../layers/dms-ui/app/entries/utils/designSystemView";

describe("the label of a solid fill in the Health panel", () => {
  it("measures the primary label on the fill and on every stop of the gradient the button draws over it, the worst of them, and leaves the other roles on their fill (fails when the label is measured on the fill alone, or the image is read for a role other than the primary)", () => {
    const image = "linear-gradient(135deg, #4dd9e6 0%, #1a2a6c 100%)";
    const light = {
      "--dms-accent-fill": "#4dd9e6",
      "--ui-on-primary": "#03171b",
      "--ui-color-success-500": "#4dd9e6",
      "--ui-on-success": "#03171b",
    };
    const solid = {
      light: { ...light, "--dms-accent-fill-image": "none" },
      dark: {},
    };
    const drawn = {
      light: { ...light, "--dms-accent-fill-image": image },
      dark: {},
    };
    const onFill_ = (values: typeof solid, role: "primary" | "success") =>
      onFill(values, role, "light")?.ratio;
    expect(onFill_(solid, "primary")).toBeGreaterThan(4.5);
    expect(onFill_(drawn, "primary")).toBe(contrastRatio("#1a2a6c", "#03171b"));
    expect(onFill_(drawn, "primary")).toBeLessThan(4.5);
    expect(onFill_(drawn, "success")).toBe(onFill_(solid, "success"));
    expect(
      onFill(
        {
          light: { ...light, "--dms-accent-fill-image": "url(x.png)" },
          dark: {},
        },
        "primary",
        "light",
      )?.ratio,
    ).toBe(onFill_(solid, "primary"));
  });

  it("measures the primary label on the colors between the stops too: black reads at 5.25 on the red stop of a red to green gradient and at 3.94 a little way between, which the panel reports (fails when only the stops are measured)", () => {
    const light = {
      "--dms-accent-fill": "#ffffff",
      "--ui-on-primary": "#000000",
      "--dms-accent-fill-image":
        "linear-gradient(135deg, #ff0000 0%, #00ff00 100%)",
    };
    const ratio = onFill({ light, dark: {} }, "primary", "light")?.ratio;
    expect(ratio).toBeGreaterThan(3.9);
    expect(ratio).toBeLessThan(4);
  });
});
