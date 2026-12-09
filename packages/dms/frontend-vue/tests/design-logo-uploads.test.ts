import { afterEach, describe, expect, it, vi } from "vitest";
import type { DesignDocument } from "../layers/dms-ui/app/entries/utils/designSystem";
import {
  logoBefore,
  logoChange,
} from "../layers/dms-ui/app/entries/utils/designLogoUploads";

const document = (
  logo: Record<string, Record<string, string>>,
): DesignDocument => ({
  theme: { brand: { logo } },
  tokens: { base: {}, light: {}, dark: {} },
});

const SERVED = new Map([
  ["/brand/icon-light.svg", "<svg id='light'/>"],
  ["/brand/icon-dark.svg", "<svg id='dark'/>"],
  ["/brand/full-light.svg", "<svg id='full'/>"],
]);

function serve(): void {
  vi.stubGlobal("fetch", async (url: string) => ({
    blob: async () =>
      new Blob([SERVED.get(url) ?? ""], { type: "image/svg+xml" }),
  }));
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("the change a tile writes", () => {
  it("names the slot and the scheme of the file it uploads (fails when the upload names the full slot)", async () => {
    const change = await logoChange(
      "collapsed",
      "dark",
      new Blob(["x"], { type: "image/png" }),
    );

    expect(change).toMatchObject({
      kind: "logo",
      slot: "collapsed",
      mode: "dark",
      upload: { slot: "collapsed", mode: "dark", contentType: "image/png" },
    });
  });

  it("removes the logo with no upload (fails when a removal uploads an empty file)", async () => {
    expect(await logoChange("email", "light", null)).toEqual({
      kind: "logo",
      slot: "email",
      mode: "light",
      upload: null,
    });
  });
});

describe("what takes a logo change back", () => {
  const folded = document({
    default: { light: "brand/full-light.svg" },
    collapsed: { light: "brand/icon-light.svg", dark: "brand/icon-dark.svg" },
  });
  const urlOf = (slot: string, scheme: string) =>
    slot === "collapsed"
      ? `/brand/icon-${scheme}.svg`
      : `/brand/full-${scheme}.svg`;

  it("gives the folded slot's two files back for the removal of its light logo, and leaves the full slot's alone (fails when undo restores the full logo or loses the dark file)", async () => {
    serve();
    const change = await logoChange("collapsed", "light", null);

    const back = await logoBefore(change, folded, urlOf);

    expect(back?.uploads?.map(({ slot, mode }) => `${slot}.${mode}`)).toEqual([
      "collapsed.light",
      "collapsed.dark",
    ]);
  });

  it("gives back the one file a replacement of the folded dark logo took (fails when undo restores both schemes)", async () => {
    serve();
    const change = await logoChange(
      "collapsed",
      "dark",
      new Blob(["new"], { type: "image/svg+xml" }),
    );

    const back = await logoBefore(change, folded, urlOf);

    expect(back?.uploads?.map(({ slot, mode }) => `${slot}.${mode}`)).toEqual([
      "collapsed.dark",
    ]);
  });

  it("removes the logo of the slot for the first upload to an empty slot (fails when undo of a first upload leaves the file)", async () => {
    serve();
    const change = await logoChange(
      "collapsed",
      "light",
      new Blob(["new"], { type: "image/svg+xml" }),
    );

    const back = await logoBefore(
      change,
      document({ default: { light: "brand/full-light.svg" } }),
      urlOf,
    );

    expect(back).toEqual({
      theme: { brand: { logo: { collapsed: null } } },
    });
  });
});
