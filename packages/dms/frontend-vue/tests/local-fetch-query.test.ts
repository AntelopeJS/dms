/**
 * The query a frame's answerer reads is the one `$fetch` (ofetch, which writes
 * it with ufo) would send: each case below is read both ways, and the
 * parameters compared as the server would parse them.
 *
 * @packageDocumentation
 */
import { withQuery } from "ufo";
import { afterEach, describe, expect, it } from "vitest";
import {
  answerFetchLocally,
  setLocalFetchAnswerer,
  type LocalFetchRequest,
} from "../layers/dms-core/app/utils/localFetchAnswers";

type Options = Parameters<typeof answerFetchLocally>[1];

/** The query the answerer is handed for a GET of `path` with `options`. */
function readQuery(path: string, options: Options): URLSearchParams {
  let read: LocalFetchRequest | undefined;
  setLocalFetchAnswerer((request) => {
    read = request;
    return undefined;
  });
  answerFetchLocally(path, options)?.catch(() => undefined);
  if (!read) throw new Error("the answerer was not asked");
  return read.query;
}

/** The query the network would receive, as ofetch merges the options into the URL and ufo writes it. */
function sentQuery(
  path: string,
  options: NonNullable<Options>,
): URLSearchParams {
  const merged = { ...options.params, ...options.query };
  const url = withQuery(path, merged);
  return new URLSearchParams(url.split("?")[1] ?? "");
}

/** The parameters of `query` in a fixed order, so two queries compare by what they hold. */
function entriesOf(query: URLSearchParams): Array<[string, string]> {
  return [...query].sort(([a, x], [b, y]) =>
    a === b ? x.localeCompare(y) : a.localeCompare(b),
  );
}

afterEach(() => {
  setLocalFetchAnswerer(undefined);
});

const PATH = "/api/mockup/desk/pages/home/fixtures/orders/rows";

describe("the query of a GET a frame answers", () => {
  it("is read as the network would receive it, for null, empty, number, boolean, object and list values (fails when null is dropped, an object reads as [object Object], or a list item is not JSON when it is not text)", () => {
    const options = {
      query: {
        nothing: null,
        empty: "",
        absent: undefined,
        zero: 0,
        no: false,
        yes: true,
        text: "a b&c+d=é/#",
        object: { status: "paid", tags: ["a", "b"] },
        list: [1, "x", null, true, { n: 1 }],
        none: [],
        spaced: ["a b", "é"],
      },
    };

    expect(entriesOf(readQuery(PATH, options))).toEqual(
      entriesOf(sentQuery(PATH, options)),
    );
    expect(readQuery(PATH, options).get("nothing")).toBe("");
    expect(readQuery(PATH, options).get("object")).toBe(
      '{"status":"paid","tags":["a","b"]}',
    );
    expect(readQuery(PATH, options).getAll("list")).toEqual([
      "1",
      "x",
      "null",
      "true",
      '{"n":1}',
    ]);
    expect(readQuery(PATH, options).has("absent")).toBe(false);
    expect(readQuery(PATH, options).has("none")).toBe(false);
  });

  it("lets an option replace the parameters of its name in the URL, and `query` replace `params`, and an undefined option drop the URL's (fails when the option is appended to the URL's parameter, or both options are sent)", () => {
    const path = `${PATH}?sortKey=total&limit=5&limit=6&offset=2`;
    const options = {
      params: { limit: 10, search: "p" },
      query: { sortKey: "name", search: "q", offset: undefined },
    };

    expect(entriesOf(readQuery(path, options))).toEqual(
      entriesOf(sentQuery(path, options)),
    );
    expect(entriesOf(readQuery(path, options))).toEqual([
      ["limit", "10"],
      ["search", "q"],
      ["sortKey", "name"],
    ]);
  });
});
