import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { expect } from "chai";
import { z } from "zod";
import { endBuildRun, mockupNameSchema, startBuildRun } from "../../../mockup";
import {
  answer,
  mockupTool,
  NAME,
  run,
  useWorkspace,
} from "../../helpers/mockup-mcp";

const MOCKUP = mockupNameSchema.parse(NAME);

const runSchema = z.object({
  run: z
    .object({
      startedBy: z.string(),
      pages: z.array(
        z.object({
          id: z.string(),
          state: z.string(),
          error: z.string().optional(),
          path: z.string().optional(),
        }),
      ),
    })
    .nullable(),
});

const reportSchema = z.object({
  ok: z.boolean(),
  waiting: z.array(z.string()),
});

describe("[unit] the MCP tools of a build started in the Studio", () => {
  const workspace = useWorkspace();
  const read = mockupTool("mockup_build_run");
  const report = mockupTool("mockup_report_build");
  const readRun = async () =>
    (await answer(read, { mockup: NAME }, runSchema)).run;

  beforeEach(async () => {
    await mkdir(join(workspace.mockups(), NAME), { recursive: true });
    await startBuildRun(
      workspace.mockups(),
      MOCKUP,
      [
        { id: "leads", title: "Leads" },
        { id: "quotes", title: "Quotes" },
      ],
      "Antony",
    );
  });

  it("give the agent the pages the user approved, take its reports, and say which pages wait (fails when the approval or a report is lost)", async () => {
    expect(await readRun()).to.deep.equal({
      startedBy: "Antony",
      pages: [
        { id: "leads", state: "waiting" },
        { id: "quotes", state: "waiting" },
      ],
    });

    expect(
      await answer(
        report,
        { mockup: NAME, page: "leads", state: "building" },
        reportSchema,
      ),
    ).to.deep.equal({ ok: true, waiting: ["quotes"] });
    await answer(
      report,
      { mockup: NAME, page: "leads", state: "failed", error: "No route" },
      reportSchema,
    );

    expect((await readRun())?.pages).to.deep.equal([
      { id: "leads", state: "failed", error: "No route" },
      { id: "quotes", state: "waiting" },
    ]);
  });

  it("keep the route the agent built a page at, and refuse one that leaves the app (fails when the Studio has nothing to link a new page to, or links a page to another site)", async () => {
    await answer(
      report,
      { mockup: NAME, page: "leads", state: "built", path: "/crm/leads" },
      reportSchema,
    );
    const outside = await run(report, {
      mockup: NAME,
      page: "quotes",
      state: "built",
      path: "//example.com/quotes",
    });

    expect(outside.isError).to.equal(true);
    expect((await readRun())?.pages).to.deep.equal([
      { id: "leads", state: "built", path: "/crm/leads" },
      { id: "quotes", state: "waiting" },
    ]);
  });

  it("refuse a failure with no error, and a page the user did not tick (fails when a page fails without a word, or an unapproved one is built)", async () => {
    const silent = await run(report, {
      mockup: NAME,
      page: "leads",
      state: "failed",
    });
    const unticked = await run(report, {
      mockup: NAME,
      page: "orders",
      state: "building",
    });

    expect([silent.isError, unticked.isError]).to.deep.equal([true, true]);
    expect(unticked.text).to.contain('did not tick page "orders"');
    expect((await readRun())?.pages.map(({ state }) => state)).to.deep.equal([
      "waiting",
      "waiting",
    ]);
  });

  it("tell an agent whose build the user ended to stop, and give no approval any more (fails when the agent goes on)", async () => {
    await endBuildRun(workspace.mockups(), MOCKUP);

    expect(await readRun()).to.equal(null);
    const late = await run(report, {
      mockup: NAME,
      page: "leads",
      state: "built",
    });
    expect(late.isError).to.equal(true);
    expect(late.text).to.contain("the user ended it");
  });
});
