import { describe, expect, it } from "vitest";
import { localizeNotificationParams } from "../layers/dms-layout/app/entries/components/pages/settings/notification/notificationDisplay";

const NAMES = new Map([["country.BE", "Belgique"]]);
const t = (key: string) => NAMES.get(key) ?? key;

describe("localizeNotificationParams", () => {
  it("names the country in the reader's language from its code (fails when the name the server wrote in the account's language of the time is kept)", () => {
    expect(
      localizeNotificationParams(
        { device: "Chrome", country: "Belgium", countryCode: "BE" },
        t,
      ),
    ).toEqual({ device: "Chrome", country: "Belgique", countryCode: "BE" });
  });

  it("keeps the server's name for a code the locale does not name", () => {
    const params = { country: "Narnia", countryCode: "XN" };
    expect(localizeNotificationParams(params, t)).toBe(params);
  });

  it("leaves parameters without a country code alone", () => {
    const params = { count: 3 };
    expect(localizeNotificationParams(params, t)).toBe(params);
    expect(localizeNotificationParams(null, t)).toBe(null);
  });
});
