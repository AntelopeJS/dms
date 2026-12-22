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

  it("names a deleted member in the reader's language wherever the server took them out (fails when the reader sees the text's key)", () => {
    const names = new Map([
      ["dms.notifications.deleted_member", "Membre supprimé"],
    ]);
    const deleted = "$dms.notifications.deleted_member";
    expect(
      localizeNotificationParams(
        { name: deleted, email: deleted, nameId: "", actor: "$ally", count: 2 },
        (key) => names.get(key) ?? key,
      ),
    ).toEqual({
      name: "Membre supprimé",
      email: "Membre supprimé",
      nameId: "",
      actor: "$ally",
      count: 2,
    });
  });

  it("leaves parameters without a country code alone", () => {
    const params = { count: 3 };
    expect(localizeNotificationParams(params, t)).toBe(params);
    expect(localizeNotificationParams(null, t)).toBe(null);
  });
});
