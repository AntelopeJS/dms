import { rm } from "node:fs/promises";
import { join } from "node:path";
import type { AxiosInstance } from "axios";
import { expect } from "chai";
import { z } from "zod";
import {
  BUILD_FILE,
  type BuildReport,
  mockupNameSchema,
  reportBuildPage,
} from "../../../mockup";
import { stubPages, structureOf } from "../../helpers/live-page";
import {
  eventually,
  followEvents,
  type FollowedStream,
} from "../../helpers/mockup-events";
import {
  MOCKUP_API as BASE,
  serveMockupRoutes,
} from "../../helpers/mockup-routes";

const NAME = mockupNameSchema.parse("desk");

const SPEC = JSON.stringify({
  version: 1,
  pages: [
    { id: "leads", title: "Leads", tree: [] },
    { id: "quotes", title: "Quotes", tree: [] },
    { id: "orders", title: "Orders", tree: [] },
    {
      id: "stock",
      title: "Stock",
      livePage: { ref: "/stock", version: "v1" },
      tree: [],
    },
    {
      id: "landing",
      title: "Landing",
      livePage: { ref: "/landing", version: "v2" },
      custom: true,
      html: "<p>Hello</p>",
    },
  ],
});

const runSchema = z.object({
  startedBy: z.string(),
  newsAt: z.string(),
  pages: z.array(
    z.object({
      id: z.string(),
      title: z.string(),
      state: z.string(),
      error: z.string().optional(),
    }),
  ),
});
type Run = z.infer<typeof runSchema>;

const refusalSchema = z.object({
  message: z.string(),
  params: z.record(z.string(), z.string()).optional(),
});

const eventSchema = z.object({ run: runSchema.nullable() });

const statesOf = (run: Run | null | undefined): string | undefined =>
  run?.pages
    .map(({ id, state, error }) => [id, state, error].filter(Boolean).join(" "))
    .join(", ");

describe("[unit] mockup routes: a build started in the Studio", () => {
  const served = serveMockupRoutes(
    SPEC,
    undefined,
    stubPages([
      structureOf("/stock", [], "v2"),
      structureOf("/landing", [], "v2"),
    ]),
    undefined,
    true,
  );
  let owner: AxiosInstance;
  let mockups: string;
  let stream: FollowedStream | undefined;

  const start = async (...pages: string[]) =>
    runSchema.parse((await owner.post(`${BASE}/desk/build`, { pages })).data);
  const retry = async (...pages: string[]) =>
    runSchema.parse(
      (await owner.post(`${BASE}/desk/build/retry`, { pages })).data,
    );
  const refused = async (path: string, body: { pages: string[] }) => {
    const answer = await owner.post(`${BASE}/desk/${path}`, body, {
      validateStatus: () => true,
    });
    return { status: answer.status, ...refusalSchema.parse(answer.data) };
  };
  const report = (said: BuildReport) => reportBuildPage(mockups, NAME, said);
  const heard = () =>
    stream?.frames
      .filter(({ event }) => event === "build")
      .map(({ data }) => eventSchema.parse(JSON.parse(data)).run) ?? [];
  const follow = async () => {
    stream?.close();
    stream = await followEvents("desk", served().ownerToken);
    expect(await eventually(() => heard().length > 0)).to.equal(true);
  };

  before(() => {
    ({ owner } = served());
    mockups = join(served().dir, "mockups");
  });

  beforeEach(() => rm(join(mockups, NAME, BUILD_FILE), { force: true }));

  afterEach(() => {
    stream?.close();
    stream = undefined;
  });

  it("holds the ticked pages alone, all waiting, in the mockup's order (fails when a page left unticked is approved)", async () => {
    const run = await start("quotes", "leads");

    expect(statesOf(run)).to.equal("leads waiting, quotes waiting");
    expect(run.startedBy).not.to.equal("");
  });

  it("follows each report of the agent live, a failure with its error, and sends a viewer that comes back the run as it is (fails when a reload or a restart loses the progress)", async () => {
    await follow();
    expect(heard()).to.deep.equal([null]);

    await start("leads", "quotes");
    await report({ page: "leads", state: "building" });
    expect(
      await eventually(
        () => statesOf(heard().at(-1)) === "leads building, quotes waiting",
      ),
    ).to.equal(true);

    await report({ page: "leads", state: "built" });
    await report({
      page: "quotes",
      state: "failed",
      error: "/quotes/lines answers 404",
    });
    await follow();

    expect(heard().map(statesOf)).to.deep.equal([
      "leads built, quotes failed /quotes/lines answers 404",
    ]);
  });

  it("runs a failed page again alone, and refuses one that is built (fails when the pages built wait again too, or the error stays)", async () => {
    await start("leads", "quotes");
    await report({ page: "leads", state: "built" });
    await report({ page: "quotes", state: "failed", error: "No route" });

    expect(statesOf(await retry("quotes"))).to.equal(
      "leads built, quotes waiting",
    );
    expect(await refused("build/retry", { pages: ["leads"] })).to.include({
      status: 409,
      message: "$dms.refusals.mockup.build_page_unknown",
    });
  });

  it("refuses a page that changed in the app since the mockup read it, one the mockup lacks, one drawn as a single sketch and an empty choice, and starts nothing (fails when a build overwrites a change of the app, or empties a page its sketch copies)", async () => {
    expect(
      await refused("build", { pages: ["leads", "stock"] }),
    ).to.deep.include({
      status: 409,
      message: "$dms.refusals.mockup.build_sync_first",
      params: { pages: "Stock" },
    });
    for (const id of ["ghost", "landing"]) {
      expect(await refused("build", { pages: [id] }), id).to.include({
        status: 409,
        message: "$dms.refusals.mockup.build_page_unknown",
      });
    }
    expect(await refused("build", { pages: [] })).to.include({ status: 400 });

    await follow();
    expect(heard()).to.deep.equal([null]);
  });

  it("starts a second build only once the first is over or ended, and tells an agent whose build was ended (fails when two builds share the pages, or an agent goes on unapproved)", async () => {
    await start("leads");
    expect(await refused("build", { pages: ["quotes"] })).to.include({
      status: 409,
      message: "$dms.refusals.mockup.build_running",
    });

    await owner.delete(`${BASE}/desk/build`);
    expect(await report({ page: "leads", state: "built" })).to.deep.equal({
      kind: "no_run",
    });
    expect(await refused("build/retry", { pages: ["leads"] })).to.include({
      status: 404,
    });

    await start("quotes");
    await report({ page: "quotes", state: "built" });
    expect(statesOf(await start("orders"))).to.equal("orders waiting");
  });
});
