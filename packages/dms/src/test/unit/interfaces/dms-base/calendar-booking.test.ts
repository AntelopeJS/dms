import { expect } from "chai";
import { ValidateBlockOptions } from "@antelopejs/interface-dms/base/block-types";
import { Calendar } from "@antelopejs/interface-dms/base/calendar";
import type { JsonValue } from "@antelopejs/interface-dms/base/types/json";

interface RawBlockOptions {
  [option: string]: JsonValue;
}

const valid = (options: RawBlockOptions) =>
  ValidateBlockOptions("Calendar", options).valid;

describe("[unit] interfaces/dms-base — Calendar relation field", () => {
  const fieldsOf = (fields: JsonValue) => ({ editing: { fields } });
  const relationField = (relation: JsonValue | undefined) =>
    fieldsOf([
      { id: "guestId", kind: "relation", ...(relation && { relation }) },
    ]);

  it("accepts a relation field that names its route, with or without the keys of a result", () => {
    expect(valid(relationField({ searchUrl: "/api/guests" }))).to.equal(true);
    expect(
      valid(
        relationField({
          searchUrl: "/api/guests",
          keyMapping: { label: "name", value: "id" },
        }),
      ),
    ).to.equal(true);
  });

  it("refuses a field kind that is neither a value kind nor a relation", () => {
    expect(valid(fieldsOf([{ id: "count", kind: "number" }]))).to.equal(false);
  });

  it("refuses a relation field that names no route: a picker with nowhere to search", () => {
    expect(valid(relationField(undefined))).to.equal(false);
    expect(valid(relationField({}))).to.equal(false);
    expect(valid(relationField({ searchUrl: "" }))).to.equal(false);
  });

  it("refuses a relation field named after a built-in field: its record is kept in the data of the event, not in its title or its start", () => {
    for (const id of ["title", "categoryId", "resourceIds", "start"]) {
      expect(
        valid(
          fieldsOf([
            { id, kind: "relation", relation: { searchUrl: "/api/guests" } },
          ]),
        ),
        id,
      ).to.equal(false);
    }
  });

  it("refuses keys of a result that are not text", () => {
    expect(
      valid(
        relationField({ searchUrl: "/api/guests", keyMapping: { label: 3 } }),
      ),
    ).to.equal(false);
    expect(
      valid(
        relationField({ searchUrl: "/api/guests", keyMapping: { value: "" } }),
      ),
    ).to.equal(false);
  });
});

describe("[unit] interfaces/dms-base — Calendar booking, print and shortcuts", () => {
  it("accepts the option of booking mode, and refuses one that lacks its route or its key", () => {
    expect(
      valid({ propose: { param: "plan", url: "/api/proposal" } }),
    ).to.equal(true);
    expect(valid({ propose: { param: "plan" } })).to.equal(false);
    expect(valid({ propose: { url: "/api/proposal" } })).to.equal(false);
    expect(valid({ propose: { param: "", url: "/api/proposal" } })).to.equal(
      false,
    );
    expect(valid({ propose: "plan" })).to.equal(false);
  });

  it("keeps booking mode out of the options of the serialized block unless it is set", () => {
    expect(Calendar({}).serializeSync().options).to.not.have.property(
      "propose",
    );
    expect(
      Calendar({
        propose: { param: "plan", url: "/api/proposal" },
      }).serializeSync().options,
    ).to.deep.include({ propose: { param: "plan", url: "/api/proposal" } });
  });

  it("accepts the print part of the toolbar as a switch, and refuses anything else", () => {
    expect(valid({ toolbar: { print: true } })).to.equal(true);
    expect(valid({ toolbar: { print: false } })).to.equal(true);
    expect(valid({ toolbar: { print: "yes" } })).to.equal(false);
  });

  it("accepts a shortcut of one letter in either case, and refuses two letters, a digit or an empty one", () => {
    const target = { type: "page", url: "/x" };
    const shortcut = (key: JsonValue) => ({
      eventActions: [{ id: "a", label: "A", target, shortcut: key }],
    });
    expect(valid(shortcut("I"))).to.equal(true);
    expect(valid(shortcut("i"))).to.equal(true);
    expect(valid(shortcut("ID"))).to.equal(false);
    expect(valid(shortcut("1"))).to.equal(false);
    expect(valid(shortcut(""))).to.equal(false);
    expect(valid(shortcut(3))).to.equal(false);
  });
});
