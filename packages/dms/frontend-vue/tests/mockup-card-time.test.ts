// @vitest-environment jsdom
import { afterEach, expect, it } from "vitest";
import { setRegionalPreferencesSource } from "../layers/dms-core/app/utils/regional";
import { built, card, mountCards } from "./helpers/mockup-cards-runtime";

afterEach(() => setRegionalPreferencesSource(() => ({})));

it("writes the exact time a mockup changed in the user's time zone, as its label does (fails when the tooltip reads 10:00 beside a label of 19:00)", async () => {
  setRegionalPreferencesSource(() => ({
    timeZone: "Asia/Tokyo",
    timeFormat: "h23",
  }));
  const root = await mountCards([
    { ...built, updatedAt: "2026-11-12T10:00:00.000Z" },
  ]);

  const time = card(root, "bike-rental").querySelector(
    "[data-dms-mockup-updated]",
  );
  expect(time?.textContent).toContain("19:00");
  expect(time?.getAttribute("title")).toContain("19:00");
});
