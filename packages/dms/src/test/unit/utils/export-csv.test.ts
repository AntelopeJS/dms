import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { expect } from "chai";
import { getExporter } from "../../../utils";
import { readText } from "../../helpers/files";

const BYTE_ORDER_MARK = "\uFEFF";

describe("[unit] utils/export-jobs — CSV writer", () => {
  let dir: string;

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "dms-export-csv-"));
  });

  afterEach(() => {
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it("quotes a header holding a comma or a quote, like the rows", () => {
    const filePath = path.join(dir, "export.csv");
    const headers = ["name", "city, country", 'say "hi"'];
    const writer = getExporter("csv").createWriter(filePath);

    writer.writeHeaders(headers);
    writer.appendRow(headers, {
      name: "Ada",
      "city, country": "London, UK",
      'say "hi"': "hello",
    });
    writer.close();

    expect(readText(filePath)).to.equal(
      `${BYTE_ORDER_MARK}name,"city, country","say ""hi"""\n` +
        `Ada,"London, UK",hello\n`,
    );
  });

  it("writes a text a spreadsheet would run as a formula as text, a header included, and leaves a negative amount and a phone number alone (fails a writer that writes the cell as stored, or that quotes every leading sign)", () => {
    const filePath = path.join(dir, "export.csv");
    const headers = ["=h", "a", "b", "c", "d", "e", "f", "g"];
    const writer = getExporter("csv").createWriter(filePath);

    writer.writeHeaders(headers);
    writer.appendRow(headers, {
      "=h": "=A1",
      a: "\t=A1",
      b: "-2+3",
      c: "-12.34",
      d: -5,
      e: "'=A1",
      f: "+1 (555) 123-4582",
      g: "+1-A1",
    });
    writer.close();

    expect(readText(filePath)).to.equal(
      `${BYTE_ORDER_MARK}'=h,a,b,c,d,e,f,g\n` +
        `'=A1,'\t=A1,'-2+3,-12.34,-5,''=A1,+1 (555) 123-4582,'+1-A1\n`,
    );
  });
});
