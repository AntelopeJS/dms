import { expect } from "chai";
import { validateMockupSpec as validate } from "../../helpers/mockup-spec-schema";

function specWith(options: {
  xaxisType?: "datetime";
  xAxis: { datetimeFormat: unknown };
}) {
  return {
    version: 1,
    pages: [
      {
        id: "stats",
        title: "Stats",
        tree: [{ id: "weeks", type: "ChartBar", options }],
      },
    ],
  };
}

describe("mockup spec JSON Schema chart x axis", () => {
  it("accepts a datetime ChartBar with xAxis.datetimeFormat", () => {
    const spec = specWith({
      xaxisType: "datetime",
      xAxis: { datetimeFormat: "dd MMM" },
    });
    expect(validate(spec), JSON.stringify(validate.errors)).to.equal(true);
  });

  it("refuses an xAxis.datetimeFormat that is not a string", () => {
    const spec = specWith({ xAxis: { datetimeFormat: 3 } });
    expect(validate(spec)).to.equal(false);
  });
});
