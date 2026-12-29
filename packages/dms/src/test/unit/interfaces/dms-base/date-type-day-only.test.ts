import { expect } from "chai";
import {
  ArrayType,
  DefaultDataTypes,
  serializeType,
} from "@antelopejs/interface-dms/base/data-types";

describe("[unit] interfaces/dms-base — DateType dayOnly", () => {
  const cellOptions = (type: DefaultDataTypes.DateType) =>
    serializeType(type)?.inputComponent.options;

  it("tells the cells of a column that its days have no time (fails when the option stays on the server)", () => {
    const days = new DefaultDataTypes.DateType({
      dayOnly: true,
      range: true,
      minDate: "2026-01-31",
    });
    expect(cellOptions(days)).to.deep.include({
      dayOnly: true,
      range: true,
      minDate: "2026-01-31",
    });
    expect(cellOptions(new DefaultDataTypes.DateType())).to.not.have.property(
      "dayOnly",
    );
  });

  it("tells it to the cells of a repeater's rows too (fails when only a table's column is told)", () => {
    const dueOn = new DefaultDataTypes.DateType({ dayOnly: true });
    const rows = serializeType(new ArrayType({ of: { dueOn } }));
    expect(rows?.inputComponent.options).to.have.nested.property(
      "columns[0].component.options.dayOnly",
      true,
    );
  });
});
