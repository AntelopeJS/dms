import { COMPONENT_ATOM_NAMES } from "@antelopejs/dms-design";
import { describe, expect, it } from "vitest";
import {
  ATOM_CATALOG,
  ATOMS_OFF_THE_CANVAS,
} from "../layers/dms-ui/app/entries/utils/designComponents";

const names: readonly string[] = COMPONENT_ATOM_NAMES;
const offTheCanvas: readonly string[] = ATOMS_OFF_THE_CANVAS;

describe("the atoms of the closed list and the Components canvas", () => {
  it("gives each atom of the closed list a tuner entry or a place in the list the canvas leaves out (fails when a new atom is added to dms-design and the Tuner silently ignores it)", () => {
    for (const name of names) {
      const tuned = Object.hasOwn(ATOM_CATALOG, name);
      expect(tuned || offTheCanvas.includes(name), name).toBe(true);
    }
  });

  it("keeps an atom out of both: a canvas atom has settings to tune, and the atoms off the canvas have no tuner entry (fails when the label gets a card whose Tuner writes nothing, or an atom is listed twice)", () => {
    for (const name of offTheCanvas) {
      expect(names, name).toContain(name);
      expect(Object.hasOwn(ATOM_CATALOG, name), name).toBe(false);
    }
    for (const name of names) {
      if (offTheCanvas.includes(name)) continue;
      const entry = Object.entries(ATOM_CATALOG).find(([key]) => key === name);
      expect(entry?.[1].via, name).toBe("ui");
      expect(
        Object.keys(entry?.[1].settings ?? {}).length,
        name,
      ).toBeGreaterThan(0);
    }
  });
});
