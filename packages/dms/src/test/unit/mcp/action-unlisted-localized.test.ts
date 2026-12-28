import type { JsonValue } from "@antelopejs/interface-dms/json";
import { expect } from "chai";
import { type CatalogueAction, draft } from "../../../mcp/actions";
import type { MemberClient } from "../../../mcp/data";

const ACTION: CatalogueAction = {
  id: "articles.content.edit",
  label: "Edit",
  kind: "edit",
  page: "articles",
  table: {
    id: "content",
    location: "/api/articles",
    rowIdKey: "_id",
    hidden: new Set(),
    unlisted: new Set(["body", "notes"]),
    encrypted: new Set(),
  },
  fieldLabels: new Map(),
  localizedFields: new Set(["title", "body"]),
};
const LISTED = { _id: "a", title: { en: "Hello", fr: "Bonjour" } };
const OPENED = { ...LISTED, body: { en: "World", fr: "Monde" } };

/** A member who may list the articles, and open one only when `opens`. */
function memberWho(opens: boolean): MemberClient {
  return {
    async send(_method, path) {
      if (path.includes("/list?"))
        return { status: 200, body: { results: [LISTED] } };
      return opens
        ? { status: 200, body: OPENED }
        : { status: 403, body: null };
    },
    get: () => Promise.reject(new Error("A draft reads rows through send")),
    excludedFields: async () => new Map(),
  };
}

async function bodyOf(opens: boolean, values: { [key: string]: JsonValue }) {
  const { requests } = await draft(memberWho(opens), ACTION, {
    rowIds: ["a"],
    values,
  });
  return requests[0]?.body;
}

describe("[unit] an agent's edit of a localized field its table does not list", () => {
  it("is refused when the member cannot open the row (fails when the other languages are erased unseen)", async () => {
    const refusal = await bodyOf(false, { body: { en: "New" } }).catch(
      (error: unknown) => error,
    );
    expect(refusal).to.include({ code: "unreadable_field" });
  });

  it("keeps the other languages when the member can open the row (fails when every unlisted field is refused)", async () => {
    expect(await bodyOf(true, { body: { en: "New" } })).to.deep.equal({
      body: { en: "New", fr: "Monde" },
    });
  });

  it("still edits a listed localized field, and an unlisted plain one, of a row read from the list (fails when the refusal ignores which field is written)", async () => {
    expect(
      await bodyOf(false, { title: { en: "Hi" }, notes: "n" }),
    ).to.deep.equal({ title: { en: "Hi", fr: "Bonjour" }, notes: "n" });
  });
});
