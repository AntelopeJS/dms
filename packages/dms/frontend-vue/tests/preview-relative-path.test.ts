import { describe, expect, it } from "vitest";
import {
  findRefusedOption,
  isRelativePath,
} from "../layers/dms-ui/app/entries/utils/blockPreview";
import { resolveUrlVariables } from "../layers/dms-ui/app/entries/utils/urlVariables";

const SITE = "https://dash.example";

describe("a URL the preview takes for a path of this site", () => {
  it.each(["/\t/evil.example/x", "/\n/evil.example/x", "/\r\\evil.example/x"])(
    "refuses %j (fails when only the slashes are read)",
    (url) => {
      expect(new URL(url, SITE).host).toBe("evil.example");
      expect(isRelativePath(url)).toBe(false);
    },
  );

  it("refuses a query token between two slashes (fails when the token is taken for a segment)", () => {
    const url = "/{{query.z}}/evil.example/x";
    const filled = resolveUrlVariables(url, { routeQuery: { z: "" } });
    expect(new URL(filled ?? "", SITE).host).toBe("evil.example");
    expect(findRefusedOption({ url })?.issue).toBe("unsafe_url");
  });

  it.each(["/", "/{{params.id}}/edit", "/api/{{ query.id }}/x", "/a b"])(
    "keeps %j (fails when every token or space is refused)",
    (url) => {
      expect(isRelativePath(url)).toBe(true);
    },
  );
});

describe("a URL option a block holds as an array of strings", () => {
  it("refuses a foreign fetchUrl written as an array (fails when the array sits where a string is read and reaches no rule)", () => {
    expect(findRefusedOption({ fetchUrl: ["https://evil.example/x"] })).toEqual(
      {
        issue: "unsafe_url",
        value: "https://evil.example/x",
      },
    );
  });

  it("refuses a javascript: target written as an array (fails when a button then runs it on press)", () => {
    expect(
      findRefusedOption({ url: ["javascript:alert(document.domain)"] }),
    ).toEqual({
      issue: "unsafe_url",
      value: "javascript:alert(document.domain)",
    });
  });

  it("refuses a write method written as an array (fails when the array is read as no method)", () => {
    expect(
      findRefusedOption({ fetchUrl: "/api/x", fetchUrlMethod: ["DELETE"] }),
    ).toEqual({ issue: "unsafe_method", value: "DELETE" });
  });

  it("keeps a list of relative paths (fails when an array of paths of this site is refused)", () => {
    expect(
      findRefusedOption({ fetchUrl: ["/api/a", "/api/b"] }),
    ).toBeUndefined();
  });

  it("checks an array under a nested key, not an array elsewhere (fails when the array's key is lost in the descent)", () => {
    expect(
      findRefusedOption({ source: { fetchUrl: ["https://evil.example"] } }),
    ).toEqual({ issue: "unsafe_url", value: "https://evil.example" });
    expect(findRefusedOption({ tags: ["https://ok.example"] })).toBeUndefined();
  });
});
