import { expect } from "chai";
import { createExportJobs } from "../../../mcp/mockup-export";
import { readContrast } from "../../../mcp/mockup-verify";
import { parseMockupName } from "../../../mockup";
import { domPage } from "../../helpers/dom-page";

const FAILURE = "locator.click: Timeout exceeded.";

function failed(): never {
  throw new Error(`${FAILURE}\nCall log:\n  - <input title="Jane Doe">`);
}

describe("[unit] what a browser tool answers when its run throws", () => {
  it("keeps the page's markup out of why the contrast could not be read (fails when the answer quotes what Playwright found on the page)", async () => {
    const read = await readContrast({
      ...domPage({ content: "" }),
      locator: failed,
    });
    expect(read).to.deep.equal({ unreadable: FAILURE });
  });

  it("keeps it out of an export's failure (fails when the message quotes what Playwright found on the page)", async () => {
    const name = parseMockupName("fleet-crm");
    if (name === undefined) throw new Error("fleet-crm is a mockup name");
    const started = createExportJobs().start(name, 1, async () => failed());
    expect(await started?.finished).to.deep.equal({
      status: "failed",
      message: `The export could not run: ${FAILURE}`,
    });
  });
});
