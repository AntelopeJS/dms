import { compileDesign, dmsDefaultDesign } from "@antelopejs/dms-design";
import { HALO_STEPS } from "@antelopejs/dms-eslint-plugin/vocabulary";
import { describe, expect, it } from "vitest";

const HALO_DECLARATION =
  /(?<name>--shadow-halo(?:-[a-z]+)?):\s*0 0 0 (?<width>\d+)px /g;

describe("the halo steps of the design lint", () => {
  it("are the halo tokens the DMS default compiles to, name for name and width for width (fails when a step is added, dropped or resized on one side)", () => {
    const dms = dmsDefaultDesign();
    const { css } = compileDesign(dms.sources, dms);
    const compiled = Object.fromEntries(
      [...css.matchAll(HALO_DECLARATION)].map((match): [string, number] => [
        String(match.groups?.name),
        Number(match.groups?.width),
      ]),
    );

    expect(compiled).toEqual(
      Object.fromEntries(
        HALO_STEPS.map(({ name, width }) => [`--${name}`, width]),
      ),
    );
  });
});
