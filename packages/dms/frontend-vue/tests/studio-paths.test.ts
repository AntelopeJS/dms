import { describe, expect, it } from "vitest";
import {
  isStudioPath,
  mockupNameOfPath,
  mockupViewerPath,
  STUDIO_NEW_PATH,
  STUDIO_PATH,
} from "../layers/dms-ui/app/entries/utils/mockupLinks";

describe("the Studio's paths", () => {
  it.each([
    [STUDIO_PATH, true],
    [STUDIO_NEW_PATH, true],
    ["/studio/x", true],
    ["/studio/x/y", true],
    ["/studio/", true],
    ["/studios", false],
    ["/studio-archive", false],
    ["/settings/studio", false],
    ["/", false],
  ])(
    "reads %s as a path of the Studio: %s (fails on a prefix test that takes /studios, or one that leaves /studio itself out)",
    (path, expected) => {
      expect(isStudioPath(path)).toBe(expected);
    },
  );

  it.each([
    ["/studio/x", "x"],
    ["/studio/x/", "x"],
    ["/studio/new/", undefined],
    ["/studio/a%20b%26c", "a b&c"],
    ["/studio", undefined],
    ["/studio/", undefined],
    ["/studio/new", undefined],
    ["/studio/x/y", undefined],
    ["/studios", undefined],
    ["/studios/x", undefined],
    ["/studio/%E0%A4%A", undefined],
  ])(
    "names the mockup of %s: %s (fails when a trailing slash hides the name, or when the New mockup page, the list, a deeper path or a path that only starts like /studio/ names a mockup, or an undecodable name throws)",
    (path, expected) => {
      expect(mockupNameOfPath(path)).toBe(expected);
    },
  );

  it("builds the viewer's path from a name and reads the name back, whatever it holds (fails when the name is not encoded, so one with a slash or a question mark leaves its segment)", () => {
    expect(mockupViewerPath("orders")).toBe("/studio/orders");
    for (const name of ["a b&c", "x/y", "q?p", "100%"]) {
      expect(mockupNameOfPath(mockupViewerPath(name))).toBe(name);
    }
  });
});
