import { describe, expect, it } from "vitest";
import {
  followNote,
  logoTiles,
  type LogoTile,
  type LogoTileKey,
} from "../layers/dms-ui/app/entries/utils/designLogos";
import { previewLogos } from "../layers/dms-ui/app/entries/utils/previewLogos";

const file = (slot: string, mode: string) =>
  `/@dms-design/systems/summer/brand/${slot}-${mode}.svg`;

/** The tiles of a design that names a file for each of `named`, written `<slot>.<scheme>`. */
function tilesOf(...named: string[]): LogoTile[] {
  return logoTiles(
    (slot, mode) => named.includes(`${slot}.${mode}`),
    (slot, mode) => file(slot, mode),
  );
}

function tile(tiles: LogoTile[], key: LogoTileKey): LogoTile {
  const found = tiles.find((candidate) => candidate.key === key);
  if (!found) throw new Error(`no ${key} tile`);
  return found;
}

describe("the tiles of the logo section", () => {
  it("lists the full and the folded logo in both schemes, then the e-mail one in light only (fails when a slot or the e-mail dark tile is missing)", () => {
    expect(tilesOf().map((entry) => entry.key)).toEqual([
      "default.light",
      "default.dark",
      "collapsed.light",
      "collapsed.dark",
      "email.light",
    ]);
  });

  it("draws the full logo in every sidebar tile of a design that names only its light file (fails when the folded tiles fall back to nothing)", () => {
    const tiles = tilesOf("default.light");

    expect(tile(tiles, "default.light")).toMatchObject({
      own: true,
      follows: undefined,
      src: file("default", "light"),
    });
    for (const key of [
      "default.dark",
      "collapsed.light",
      "collapsed.dark",
    ] as const) {
      expect(tile(tiles, key)).toMatchObject({
        own: false,
        follows: "default.light",
        src: file("default", "light"),
      });
    }
    expect(tile(tiles, "email.light")).toMatchObject({
      own: false,
      follows: undefined,
      src: undefined,
    });
  });

  it("draws the folded dark logo from the folded light one before the full dark one (fails when the chain skips the folded slot's own light)", () => {
    const tiles = tilesOf("default.light", "default.dark", "collapsed.light");

    expect(tile(tiles, "collapsed.dark")).toMatchObject({
      follows: "collapsed.light",
      src: file("collapsed", "light"),
    });
  });

  it("draws the full dark logo in the folded dark tile when the folded slot has no file (fails when it shows the full light one)", () => {
    const tiles = tilesOf("default.light", "default.dark");

    expect(tile(tiles, "collapsed.dark")).toMatchObject({
      follows: "default.dark",
      src: file("default", "dark"),
    });
    expect(tile(tiles, "collapsed.light")).toMatchObject({
      follows: "default.light",
      src: file("default", "light"),
    });
  });

  it("leaves every tile empty for a design with no logo (fails when a tile invents a logo)", () => {
    for (const entry of tilesOf()) {
      expect(entry).toMatchObject({
        own: false,
        follows: undefined,
        src: undefined,
      });
    }
  });

  it("takes a dark file only for a slot that has the light one, which the design is refused without (fails when a dark tile can write a dark-only slot)", () => {
    const tiles = tilesOf("default.light");

    expect(tile(tiles, "default.dark").isWritable).toBe(true);
    expect(tile(tiles, "collapsed.light").isWritable).toBe(true);
    expect(tile(tiles, "collapsed.dark").isWritable).toBe(false);
    expect(tile(tiles, "email.light").isWritable).toBe(true);
  });
});

describe("what a tile that follows another says", () => {
  it("says light for the light logo of its own slot and full for the full logo (fails when the folded tile says light)", () => {
    const tiles = tilesOf("default.light", "collapsed.light");

    expect(followNote(tile(tiles, "default.dark"))).toBe("light");
    expect(followNote(tile(tiles, "collapsed.dark"))).toBe("light");
    expect(followNote(tile(tilesOf("default.light"), "collapsed.light"))).toBe(
      "full",
    );
    expect(followNote(tile(tiles, "default.light"))).toBeUndefined();
  });
});

describe("the logos a page frame draws for a design system", () => {
  it("resolves the fallbacks before sending them, the folded sidebar included (fails when the frame keeps the DMS icon for a system with a full logo only)", () => {
    expect(previewLogos(tilesOf("default.light"))).toEqual({
      default: {
        light: file("default", "light"),
        dark: file("default", "light"),
      },
      collapsed: {
        light: file("default", "light"),
        dark: file("default", "light"),
      },
    });
  });

  it("sends each slot's own files in both schemes (fails when the folded slot reuses the full files)", () => {
    expect(
      previewLogos(
        tilesOf(
          "default.light",
          "default.dark",
          "collapsed.light",
          "collapsed.dark",
        ),
      ),
    ).toEqual({
      default: {
        light: file("default", "light"),
        dark: file("default", "dark"),
      },
      collapsed: {
        light: file("collapsed", "light"),
        dark: file("collapsed", "dark"),
      },
    });
  });

  it("sends nothing for a design system with no sidebar logo, and not the e-mail one (fails when the e-mail logo reaches the sidebar)", () => {
    expect(previewLogos(tilesOf())).toBeUndefined();
    expect(previewLogos(tilesOf("email.light"))).toBeUndefined();
  });

  it("leaves out a logo whose file name a preview frame refuses, and draws the slot's other one in both schemes (fails when it is sent, and the frame then refuses every colour of the design with it)", () => {
    const refused = "/@dms-design/systems/summer/brand/Logo Dark.svg";
    const tiles = logoTiles(
      (slot) => slot === "default",
      (slot, mode) => (mode === "dark" ? refused : file(slot, mode)),
    );
    const light = file("default", "light");

    expect(previewLogos(tiles)?.default).toEqual({ light, dark: light });
  });
});
