import { assert, expect } from "chai";
import type { User } from "@antelopejs/interface-dms/auth/db";
import {
  AUTOMATIC_PREFERENCE,
  applyRegionalPreferences,
  regionFormSchema,
  readRegionalPreferences,
  toRegionFormValues,
  regionPreferencesForm,
} from "../../../../pages/account";
import { regionalPreferencesSchema } from "../../../../validation";
import { plainPasswordUserFixture } from "../../../helpers/user-fixture";

const PASSWORD_HASH = "$2b$10$kept-hash";

function storedUser(): User {
  return plainPasswordUserFixture({
    _id: "regional-user",
    email: "ada@acme.dev",
    name: "Ada",
    language: "en",
    password: PASSWORD_HASH,
    timeZone: "Asia/Tokyo",
  });
}

describe("[unit] regional preferences — validation", () => {
  it("accepts IANA zones, the three week starts and both clocks", () => {
    expect(
      regionalPreferencesSchema.parse({
        timeZone: "America/Argentina/Buenos_Aires",
        weekStart: 6,
        timeFormat: "h12",
        dateFormat: "text",
      }),
    ).to.deep.equal({
      timeZone: "America/Argentina/Buenos_Aires",
      weekStart: 6,
      timeFormat: "h12",
      dateFormat: "text",
    });
    expect(regionalPreferencesSchema.parse({ timeZone: null })).to.deep.equal({
      timeZone: null,
    });
  });

  it("refuses unknown zones, other weekdays and unknown fields", () => {
    expect(
      regionalPreferencesSchema.safeParse({ timeZone: "Mars/Olympus" }).success,
    ).to.equal(false);
    expect(
      regionalPreferencesSchema.safeParse({ weekStart: 3 }).success,
    ).to.equal(false);
    expect(
      regionalPreferencesSchema.safeParse({ password: "x" }).success,
    ).to.equal(false);
  });
});

describe("[unit] regional preferences — saving onto the user row", () => {
  it("changes the fields the body names and keeps the rest of the row", () => {
    const user = storedUser();
    applyRegionalPreferences(user, { weekStart: 0, timeFormat: null });
    expect(user.password).to.equal(PASSWORD_HASH);
    expect(user.timeZone).to.equal("Asia/Tokyo");
    expect(readRegionalPreferences(user)).to.deep.equal({
      language: "en",
      timeZone: "Asia/Tokyo",
      weekStart: 0,
      timeFormat: null,
      dateFormat: null,
    });
  });

  it("puts a preference back on automatic with null", () => {
    const user = storedUser();
    applyRegionalPreferences(user, { timeZone: null, language: "fr" });
    expect(user.timeZone).to.equal(null);
    expect(user.language).to.equal("fr");
  });
});

describe("[unit] regional preferences — the Language & region form", () => {
  it("shows an unset preference as automatic and keeps the language", () => {
    expect(
      toRegionFormValues({
        language: "fr",
        timeZone: "Asia/Tokyo",
        weekStart: null,
        timeFormat: "h12",
        dateFormat: null,
      }),
    ).to.deep.equal({
      language: "fr",
      timeZone: "Asia/Tokyo",
      weekStart: AUTOMATIC_PREFERENCE,
      timeFormat: "h12",
      dateFormat: AUTOMATIC_PREFERENCE,
    });
  });

  it("saves automatic as null, which the schema accepts", () => {
    expect(
      regionFormSchema.parse({ weekStart: AUTOMATIC_PREFERENCE }),
    ).to.deep.equal({ weekStart: null });
    expect(regionFormSchema.parse({ language: "fr" })).to.deep.equal({
      language: "fr",
    });
  });

  it("carries the first day of the week as the text of its option", () => {
    expect(
      toRegionFormValues({
        language: "en",
        timeZone: null,
        weekStart: 1,
        timeFormat: null,
        dateFormat: null,
      }).weekStart,
    ).to.equal("1");
    expect(regionFormSchema.parse({ weekStart: "6" })).to.deep.equal({
      weekStart: 6,
    });
  });

  for (const weekStart of ["", " ", "0.0"]) {
    it(`refuses ${JSON.stringify(weekStart)}, which is no option of the first day of the week`, () => {
      expect(regionFormSchema.safeParse({ weekStart }).success).to.equal(false);
    });
  }

  it("is one instant form with a section per group", () => {
    const { options } = regionPreferencesForm().serializeSync();
    assert.isDefined(options);
    expect(options?.saveMode).to.equal("instant");
    expect(options?.sections?.map((section) => section.id)).to.deep.equal([
      "language",
      "time",
    ]);
    expect(
      options?.sections?.flatMap((section) => section.fieldIds),
    ).to.deep.equal([
      "language",
      "timeZone",
      "weekStart",
      "timeFormat",
      "dateFormat",
    ]);
  });
});
