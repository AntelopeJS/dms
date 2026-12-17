import {
  compileDesign,
  dmsDefaultDesign,
  parseDesign,
} from "@antelopejs/dms-design";
import { describe, expect, it } from "vitest";
import type { DesignDocument } from "../layers/dms-ui/app/entries/utils/designSystem";
import {
  type DesignPatch,
  patchOf,
} from "../layers/dms-ui/app/entries/utils/designSystemEdits";
import {
  SHADOW_STYLES,
  shadowChange,
  shadowStyleOf,
} from "../layers/dms-ui/app/entries/utils/designComponents";

function document(): DesignDocument {
  return { theme: {}, tokens: { base: {}, light: {}, dark: {} } };
}

describe("the shadow preset of the panel", () => {
  const surface = (settings: Record<string, string>): DesignDocument => ({
    ...document(),
    theme: { components: { surface: { "*": settings } } },
  });
  const resolved = (patch: DesignPatch) => {
    const source = parseDesign((file) =>
      file === "theme.json" ? JSON.stringify(patch.theme ?? {}) : undefined,
    );
    if (!source) throw new Error("the theme does not parse");
    const dms = dmsDefaultDesign();
    return compileDesign([...dms.sources, source], dms).resolved.light;
  };

  it.each(SHADOW_STYLES.slice(1))(
    "offers only styles the compiler accepts, and %s draws a shadow other than the soft default's on the cards (fails when the panel lists a style the schema refuses, or one that draws nothing new)",
    (style) => {
      expect(
        resolved(patchOf(shadowChange(style)))["--dms-card-shadow"],
      ).not.toBe(resolved({})["--dms-card-shadow"]);
    },
  );

  it.each(SHADOW_STYLES.slice(1))(
    "writes the %s style to the card's shadow and to the controls' together, under the whole surface (fails when one shadow is left to the other style, or a role scope takes it)",
    (style) => {
      expect(patchOf(shadowChange(style)).theme).toEqual({
        components: {
          surface: { "*": { cardShadow: style, controlShadow: style } },
        },
      });
    },
  );

  it("writes the soft style as the removal of both shadows, the DMS default's own (fails when soft is written by name, so the design system holds a setting it need not)", () => {
    expect(patchOf(shadowChange("soft")).theme).toEqual({
      components: {
        surface: { "*": { cardShadow: null, controlShadow: null } },
      },
    });
  });

  it("is compiled by the design system to the shadow of the style on the cards and on each part of the controls (fails when the editor writes a style the compiler refuses, or only the cards follow)", () => {
    const light = resolved(patchOf(shadowChange("hard")));
    for (const variable of [
      "--dms-card-shadow",
      "--dms-control-shadow",
      "--dms-control-shadow-flat",
      "--dms-control-shadow-tile",
    ]) {
      expect(light[variable]).toBe(light["--dms-shadow-hard"]);
    }
  });

  it("reads back the style the two shadows share, soft when neither is set, and none while they differ (fails when a half-set surface lights a preset, or an unset one lights none)", () => {
    expect(shadowStyleOf(undefined)).toBe("soft");
    expect(shadowStyleOf(document())).toBe("soft");
    expect(
      shadowStyleOf(surface({ cardShadow: "glow", controlShadow: "glow" })),
    ).toBe("glow");
    expect(shadowStyleOf(surface({ cardShadow: "soft" }))).toBe("soft");
    expect(shadowStyleOf(surface({ cardShadow: "hard" }))).toBeUndefined();
    expect(
      shadowStyleOf(surface({ cardShadow: "hard", controlShadow: "none" })),
    ).toBeUndefined();
  });
});
