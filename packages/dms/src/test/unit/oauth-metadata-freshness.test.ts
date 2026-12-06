import { expect } from "chai";
import {
  DEFAULT_FRESH_MS,
  freshForMs,
  MAX_FRESH_MS,
} from "../../implementations/dms-auth/oauth/metadata-document-fetch";

describe("[unit] how long a metadata document stays fresh", () => {
  it("is not reused after no-store or no-cache, whatever else the header says (fails if a max-age beside no-cache keeps the copy)", () => {
    for (const header of [
      "no-store",
      "no-cache",
      "NO-CACHE",
      "private, no-store",
      "max-age=3600, no-cache",
      "no-store, max-age=3600",
    ]) {
      expect(freshForMs(header), header).to.equal(0);
    }
  });

  it("follows max-age in seconds (fails if the unit is milliseconds or the directive is not read)", () => {
    expect(freshForMs("max-age=60")).to.equal(60_000);
    expect(freshForMs("public, max-age=120, must-revalidate")).to.equal(
      120_000,
    );
    expect(freshForMs("Max-Age=30")).to.equal(30_000);
    expect(freshForMs("max-age=0")).to.equal(0);
  });

  it("caps max-age at 24 hours (fails if a document can stay fresh for a week)", () => {
    expect(MAX_FRESH_MS).to.equal(24 * 60 * 60 * 1000);
    expect(freshForMs("max-age=86400")).to.equal(MAX_FRESH_MS);
    expect(freshForMs("max-age=604800")).to.equal(MAX_FRESH_MS);
  });

  it("falls back to one hour when the response names no usable lifetime (fails if a missing header means forever or never)", () => {
    expect(DEFAULT_FRESH_MS).to.equal(60 * 60 * 1000);
    for (const header of [
      undefined,
      "",
      "public",
      "max-age=soon",
      "max-age=-5",
      "max-age=",
      "s-maxage=60",
    ]) {
      expect(freshForMs(header), String(header)).to.equal(DEFAULT_FRESH_MS);
    }
  });
});
