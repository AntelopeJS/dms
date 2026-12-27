import { expect } from "chai";
import { proposeMapping } from "../../../implementations/dms-builder/engine";
import { Column, Input, Relation } from "./analysis-catalog";

describe("the titles an analysis gives: a name split at its accents is no word a person reads", () => {
  it("titles an accented name with its letters, words split where its case says (L2)", () => {
    const events = Relation({
      relation: "erp.événements",
      key: ["id"],
      columns: [
        Column("id", "string"),
        Column("name", "string"),
        Column("prénom", "string"),
        Column("dateDeCréation", "date"),
        Column("straße_2", "string"),
      ],
    });
    const { title, fields } = proposeMapping(Input([events], [])).resources[0];
    expect(
      [title, ...fields.map(({ label }) => label)].map(({ value }) => value),
    ).to.deep.equal([
      "Événements",
      "Id",
      "Name",
      "Prénom",
      "Date de création",
      "Straße 2",
    ]);
  });
});
