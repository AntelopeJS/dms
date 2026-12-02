import { describe, expect, it } from "vitest";
import {
  displayTitle,
  withDisplayTitles,
} from "../layers/dms-ui/app/entries/utils/mockupTitles";

const TEXTS = new Map([
  ["saas.tenant_billing.page.title", "Billing"],
  ["page.settings.title", "Settings"],
]);

/** The dashboard's `processI18n`: a `$` key as its text, the bare key when the locale has none, any other text as it is. */
function processI18n(text: string): string {
  if (!text.startsWith("$")) return text;
  const key = text.slice(1);
  return TEXTS.get(key) ?? key;
}

describe("the title the viewer shows for a page", () => {
  it("is the translated text of an i18n key and the text of any other title as written, a `$` in it included (fails when a key is shown raw, a plain title is changed, or a title that starts with `$` loses it)", () => {
    expect(displayTitle("$saas.tenant_billing.page.title", processI18n)).toBe(
      "Billing",
    );
    expect(displayTitle("$page.settings.title", processI18n)).toBe("Settings");
    expect(displayTitle("Orders", processI18n)).toBe("Orders");
    expect(displayTitle("$50 plan", processI18n)).toBe("$50 plan");
    expect(displayTitle("$saas.missing.title", processI18n)).toBe(
      "$saas.missing.title",
    );
  });

  it("is derived once for every page of the viewer, and leaves a page with nothing to translate as it is (fails when a surface still reads the page's key, or a page is copied for nothing)", () => {
    const registered = {
      id: "billing",
      title: "$saas.tenant_billing.page.title",
      place: "extension",
    };
    const written = { id: "orders", title: "Orders", place: "app" };

    const pages = withDisplayTitles([registered, written], processI18n);

    expect(pages).toEqual([{ ...registered, title: "Billing" }, written]);
    expect(pages[1]).toBe(written);
    expect(registered.title).toBe("$saas.tenant_billing.page.title");
  });
});
