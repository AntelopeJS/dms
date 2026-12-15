import { describe, expect, it } from "vitest";
import { toasterPositionFor } from "../layers/dms-layout/app/entries/mockups/studioToaster";

describe("the corner the toasts stack in", () => {
  it.each(["/mockup", "/mockups", "/mockups/", "/mockups/new"])(
    "is bottom left in the Studio, at %s: the viewer of a mockup, the list and the new-mockup page, where the assistant's composer sits bottom right (fails when a toast of the Studio covers the composer)",
    (path) => {
      expect(toasterPositionFor(path)).toBe("bottom-left");
    },
  );

  it.each([
    "/",
    "/dashboard",
    "/mockups-archive",
    "/mockupsmith",
    "/settings/mockups",
  ])(
    "stays bottom right elsewhere, at %s (fails when a path that only starts like the Studio's moves the toasts)",
    (path) => {
      expect(toasterPositionFor(path)).toBe("bottom-right");
    },
  );
});
