import { compileDesign, dmsDefaultDesign } from "@antelopejs/dms-design";
import { createTV } from "tailwind-variants";
import { describe, expect, it } from "vitest";
import appConfig from "../layers/dms-layout/app/app.config";

const tv = createTV(appConfig.ui.tv);

/** The shadows the DMS default adds to Tailwind's own scale, each a class. */
function namedShadows(): string[] {
  const dms = dmsDefaultDesign();
  const { tailwindTheme } = compileDesign(dms.sources, dms);
  return [...tailwindTheme.matchAll(/^ {2}--shadow-([\w-]+):/gmu)].map(
    (match) => match[1] ?? "",
  );
}

describe("a shadow class of the DMS default beside another shadow class", () => {
  it("lists the halo scale among the shadows of the theme", () => {
    expect(namedShadows()).toEqual(
      expect.arrayContaining([
        "halo-sm",
        "halo",
        "halo-lg",
        "halo-xl",
        "glow",
        "edge",
        "edge-end",
      ]),
    );
  });

  it.each(namedShadows())(
    "replaces a shadow step, as a variant or a class prop does, so shadow-%s is the shadow the element draws (fails when the merge files it as a colour and keeps both)",
    (name) => {
      const draw = tv({
        base: "shadow-(--shadow-xs) shadow-sm",
        variants: { open: { true: `shadow-${name}` } },
      });
      expect(draw({ open: true })).toBe(`shadow-${name}`);
      expect(draw({ class: `shadow-${name}` })).toBe(`shadow-${name}`);
    },
  );

  it("keeps the last of two halo sizes, and a shadow color beside a halo", () => {
    const draw = tv({ base: "shadow-halo-sm text-primary" });
    expect(draw({ class: "shadow-halo-lg" })).toBe(
      "text-primary shadow-halo-lg",
    );
    expect(tv({ base: "shadow-halo shadow-red-500" })()).toBe(
      "shadow-halo shadow-red-500",
    );
  });
});
