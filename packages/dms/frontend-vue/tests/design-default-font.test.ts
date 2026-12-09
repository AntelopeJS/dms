import { describe, expect, it } from "vitest";
import { defaultFontFamily } from "../layers/dms-ui/app/entries/utils/designSystemView";

const values = (sans: string, heading = "var(--font-sans)") => ({
  light: { "--font-sans": sans, "--font-heading": heading },
  dark: {},
});

describe("the family a font select's default entry names", () => {
  it("reads the body and mono defaults from the DMS default's tokens, whatever the design draws now (fails when the name is hard-coded, or follows the project's own font)", () => {
    const own = values('Inter, "Geist", sans-serif');

    expect(defaultFontFamily("sans", own)).toBe("Geist");
    expect(defaultFontFamily("mono", own)).toBe("Geist Mono");
  });

  it("names the family the body uses now for the headings, since the DMS default draws them in the body font (fails when the headings name Geist while the body is Inter)", () => {
    expect(defaultFontFamily("heading", values("Geist, sans-serif"))).toBe(
      "Geist",
    );
    expect(defaultFontFamily("heading", values('Inter, "Geist"'))).toBe(
      "Inter",
    );
    expect(defaultFontFamily("heading", values('"IBM Plex Sans", serif'))).toBe(
      "IBM Plex Sans",
    );
  });
});
