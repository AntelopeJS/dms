import { expect } from "chai";
import { parseEnv } from "node:util";
import {
  envLine,
  envValue,
  withEnvLine,
  withoutEnvLine,
} from "../../../implementations/dms-builder/engine";

describe("lines of a .env, read as Node and dotenv read them, so Edit and Remove see the value the project gets", () => {
  it("read export, spaces around =, either quote and a trailing comment", () => {
    const text = [
      "export A=1",
      "B = two",
      "C='x # y'",
      'D="p://u:s@h/db"',
      "E=plain # a note",
    ].join("\n");
    expect(
      ["A", "B", "C", "D", "E"].map((name) => envValue(text, name)),
    ).to.deep.equal(["1", "two", "x # y", "p://u:s@h/db", "plain"]);
  });

  it("take the last of several lines, as loadEnvFile does", () => {
    expect(envValue("URL=old\nURL=new\n", "URL")).to.equal("new");
  });

  it("are replaced together, keeping a CRLF file's line ends", () => {
    expect(
      withEnvLine("URL=old\r\nKEEP=1\r\nURL=older\r\n", "URL", 'URL="n"'),
    ).to.equal('URL="n"\r\nKEEP=1\r\nURL="n"\r\n');
  });

  it("are removed in every form, nothing else with them", () => {
    expect(
      withoutEnvLine("export URL='a'\r\nKEEP=1\r\nURL = b\r\n", "URL"),
    ).to.equal("KEEP=1\r\n");
  });

  it("stop an unquoted value at a #, with or without a space before it", () => {
    expect(envValue("URL=p://u:s#1@h/db\n", "URL")).to.equal("p://u:s");
  });

  const MULTI_LINE =
    "NOTE='first\nURL=inner\nlast'\nURL=\"a\nTAIL=b\"\nKEEP=1\n";

  it("are replaced over every line of a quoted value, and never inside another's", () => {
    expect(withEnvLine(MULTI_LINE, "URL", "URL=new")).to.equal(
      "NOTE='first\nURL=inner\nlast'\nURL=new\nKEEP=1\n",
    );
  });

  it("are removed over every line of a quoted value, and never inside another's", () => {
    expect(withoutEnvLine(MULTI_LINE, "URL")).to.equal(
      "NOTE='first\nURL=inner\nlast'\nKEEP=1\n",
    );
  });

  it("give back the value written, a backslash before an n among it", () => {
    for (const value of ["C:\\new\\db", "it's\\n", "a#b", "plain"]) {
      expect(parseEnv(envLine("URL", value) ?? "").URL).to.equal(value);
    }
    expect(envLine("URL", "'`\\n")).to.equal(undefined);
  });
});
