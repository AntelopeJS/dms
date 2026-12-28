import { expect } from "chai";
import { z } from "zod";
import type { DesignUpdate } from "@antelopejs/interface-dms-builder";
import { UpdateDesign } from "../../../implementations/dms-builder";
import { downloadGoogleFonts } from "../../../implementations/dms-builder/engine";
import { expectOk } from "./harness";
import {
  designFileNames,
  designPath,
  readDesignJson,
} from "./helpers/design-harness";
import {
  FRAUNCES,
  googleRequests,
  headingFont,
  refusalOf,
  serveGoogle,
  stylesheet,
  variableFaces,
  withDesignFixture,
} from "./helpers/google-fonts-fake";

function fonts(stacks: Record<string, readonly string[]>): DesignUpdate {
  return {
    action: "Set the fonts",
    tokens: {
      base: {
        font: Object.fromEntries(
          Object.entries(stacks).map(([slot, stack]) => [
            slot,
            { $type: "fontFamily", $value: [...stack] },
          ]),
        ),
      },
    },
  };
}

const FONT_TOKENS = z.object({
  font: z.record(
    z.string(),
    z.union([
      z.object({ $value: z.union([z.string(), z.array(z.string())]) }),
      z.string().transform(() => undefined),
    ]),
  ),
});

function writtenStack(slot: string): string | string[] | undefined {
  const { font } = FONT_TOKENS.parse(readDesignJson("tokens/base.tokens.json"));
  return new Map(Object.entries(font)).get(slot)?.$value;
}

const MONO = new Map([
  ...FRAUNCES,
  [
    "JetBrains Mono",
    stylesheet("JetBrains Mono", variableFaces("jetbrainsmono")),
  ],
]);

function completesAFontNamedAlone(): void {
  for (const { sent, font } of [
    {
      sent: "no $type over a token that has one",
      font: { heading: { $value: ["Fraunces"] } },
    },
    {
      sent: "a $value given as a string",
      font: { heading: { $value: "Fraunces" } },
    },
    {
      sent: "the $type on the group of a new token",
      font: { $type: "fontFamily", heading: { $value: ["Fraunces"] } },
    },
  ]) {
    it(`completes a font named alone with ${sent} (fails when only a $type and a list sent together are completed)`, async () => {
      serveGoogle(MONO);
      if (!("$type" in font)) {
        expectOk(
          await UpdateDesign(headingFont(["Georgia", "serif"])),
          "UpdateDesign",
        );
      }
      expectOk(
        await UpdateDesign({
          action: "Set the heading font",
          tokens: { base: { font } },
        }),
        "UpdateDesign",
      );
      expect(writtenStack("heading")).to.deep.equal([
        "Fraunces",
        "ui-serif",
        "Georgia",
        "serif",
      ]);
    });
  }
}

describe("fonts devices carry, and the limits of a fetch", function () {
  withDesignFixture.call(this);

  it("accepts a font devices carry named first, without any request, and still refuses another name Google Fonts does not have (fails when Georgia or Helvetica Neue is refused)", async () => {
    serveGoogle(new Map());
    for (const family of [
      "Georgia",
      "Helvetica Neue",
      "Arial",
      "Times New Roman",
      "Segoe UI",
    ]) {
      expectOk(
        await UpdateDesign(headingFont([family, "serif"])),
        `UpdateDesign ${family}`,
      );
    }
    expect(googleRequests()).to.deep.equal([]);
    expect(
      refusalOf(await UpdateDesign(headingFont(["Brand Sans Pro", "serif"]))),
    ).to.contain('"Brand Sans Pro" is not a Google Fonts family');
  });

  it("refuses an update that would fetch more than three new families, before any request (fails when one update can fetch any number of families)", async () => {
    const families = ["Fraunces", "Lora", "Inconsolata", "Caveat"];
    serveGoogle(
      new Map(
        families.map((family) => [
          family,
          stylesheet(family, variableFaces(family.toLowerCase())),
        ]),
      ),
    );
    const result = await UpdateDesign(
      fonts({
        sans: [families[0] ?? ""],
        heading: [families[1] ?? ""],
        mono: [families[2] ?? ""],
        display: [families[3] ?? ""],
      }),
    );
    expect(refusalOf(result)).to.contain(
      "at most 3 Google Fonts families in one update",
    );
    expect(googleRequests()).to.deep.equal([]);
    expect(designFileNames()).to.deep.equal([]);
  });

  it("gives up on Google Fonts at the update's deadline and says so (fails when a request that never answers holds the update)", async () => {
    globalThis.fetch = (_input: string | URL | Request, init?: RequestInit) =>
      new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () =>
          reject(init.signal?.reason),
        );
      });
    const started = Date.now();
    const answer = await downloadGoogleFonts(["Fraunces"], designPath(""), {
      deadlineMs: 300,
    });
    expect(Date.now() - started).to.be.below(5_000);
    expect(answer).to.be.a("string").and.contain("within");
  });

  it("completes a stack that names only a font the builder fetches or hosts with the fallbacks of its category, and keeps a stack given whole (fails when a serif heading falls back to a sans-serif stack)", async () => {
    serveGoogle(MONO);
    expectOk(
      await UpdateDesign(
        fonts({
          heading: ["Fraunces"],
          mono: ["JetBrains Mono"],
          sans: ["Source Serif 4"],
        }),
      ),
      "UpdateDesign",
    );
    expect(writtenStack("heading")).to.deep.equal([
      "Fraunces",
      "ui-serif",
      "Georgia",
      "serif",
    ]);
    expect(writtenStack("mono")).to.deep.equal([
      "JetBrains Mono",
      "ui-monospace",
      "SF Mono",
      "Menlo",
      "monospace",
    ]);
    expect(writtenStack("sans")).to.deep.equal([
      "Source Serif 4",
      "ui-serif",
      "Georgia",
      "serif",
    ]);
    expectOk(
      await UpdateDesign(fonts({ heading: ["Fraunces", "Times", "serif"] })),
      "UpdateDesign",
    );
    expect(writtenStack("heading")).to.deep.equal([
      "Fraunces",
      "Times",
      "serif",
    ]);
  });

  completesAFontNamedAlone();
});
