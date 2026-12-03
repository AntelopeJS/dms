import {
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rm,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect } from "chai";
import {
  getRegisteredRoutes,
  UnregisterRoute,
} from "@antelopejs/interface-api";
import { z } from "zod";
import {
  closeMockupStreams,
  createMockupEngine,
  type MockupEngine,
  MockupStore,
  registerMockupRoutes,
} from "../../../mockup";
import type { AxiosInstance } from "axios";
import { authorizedClient, registerUser } from "../../helpers/auth";

const BASE = "/api/mockup";
let client: AxiosInstance;

const SPEC = {
  version: 1,
  pages: [
    {
      id: "home",
      title: "Home",
      tree: [{ type: "KpiCard", options: { title: "Revenue" } }],
    },
  ],
};

const sourceSchema = z.object({
  spec: z.record(z.string(), z.unknown()),
  digest: z.string(),
});

const writeSchema = z.union([
  z.object({ ok: z.literal(true), digest: z.string() }),
  z.object({
    ok: z.literal(false),
    errors: z.array(z.object({ path: z.string(), message: z.string() })),
  }),
]);

const catalogSchema = z.object({
  blocks: z.array(
    z
      .object({ type: z.string(), config: z.record(z.string(), z.unknown()) })
      .passthrough(),
  ),
});

describe("[unit] mockup spec source routes", () => {
  let base: string;
  let specPath: string;
  let engine: MockupEngine;
  const routeIds: number[] = [];

  before(async () => {
    client = authorizedClient(
      (await registerUser({ owner: true })).accessToken,
    );
    base = await mkdtemp(join(tmpdir(), "dms-mockup-source-"));
    await mkdir(join(base, "mockups", "desk"), { recursive: true });
    specPath = join(base, "mockups", "desk", "spec.json");
    engine = createMockupEngine(new MockupStore(join(base, "mockups")));
    registerMockupRoutes(engine);
    routeIds.push(
      ...getRegisteredRoutes()
        .filter((route) => route.location.startsWith(BASE))
        .map((route) => Number(route.id)),
    );
  });

  beforeEach(() => writeFile(specPath, JSON.stringify(SPEC)));

  after(async () => {
    routeIds.forEach(UnregisterRoute);
    closeMockupStreams(engine);
    engine.store.close();
    await rm(base, { recursive: true, force: true });
  });

  it("serves the spec as written, before any compilation", async () => {
    const answer = await client.get(`${BASE}/desk/spec`);

    expect(answer.status).to.equal(200);
    expect(sourceSchema.parse(answer.data).spec).to.deep.equal(SPEC);
  });

  it("answers 304 with no body to a read that lists the ETag it was sent, and the whole spec once the file changed (fails when each read sends the spec again, or a changed spec is answered 304)", async () => {
    const first = await client.get(`${BASE}/desk/spec`);
    const etag = String(first.headers.etag);
    const ifNoneMatch = (value: string) => ({
      headers: { "If-None-Match": value },
      validateStatus: () => true,
    });
    const same = await client.get(`${BASE}/desk/spec`, ifNoneMatch(etag));
    await writeFile(specPath, JSON.stringify({ ...SPEC, title: "By the AI" }));
    const changed = await client.get(`${BASE}/desk/spec`, ifNoneMatch(etag));

    expect(first.headers["cache-control"]).to.equal("private, no-cache");
    expect(same.status).to.equal(304);
    expect(same.data).to.equal("");
    expect(changed.status).to.equal(200);
    expect(sourceSchema.parse(changed.data).spec).to.have.property(
      "title",
      "By the AI",
    );
    expect(String(changed.headers.etag)).to.not.equal(etag);
  });

  it("writes a valid spec and answers the digest the next read serves", async () => {
    const { digest } = sourceSchema.parse(
      (await client.get(`${BASE}/desk/spec`)).data,
    );
    const renamed = {
      ...SPEC,
      pages: [{ ...SPEC.pages[0], title: "Start" }],
    };

    const written = writeSchema.parse(
      (await client.put(`${BASE}/desk/spec`, { spec: renamed, digest })).data,
    );
    const reread = sourceSchema.parse(
      (await client.get(`${BASE}/desk/spec`)).data,
    );

    expect(written.ok && written.digest).to.equal(reread.digest);
    expect(reread.spec).to.deep.equal(renamed);
  });

  it("refuses a write based on a spec that changed since it was read", async () => {
    const { digest } = sourceSchema.parse(
      (await client.get(`${BASE}/desk/spec`)).data,
    );
    await writeFile(specPath, JSON.stringify({ ...SPEC, title: "By the AI" }));

    const refused = await client.put(`${BASE}/desk/spec`, {
      spec: SPEC,
      digest,
    });

    expect(refused.status).to.equal(409);
    expect(JSON.parse(await readFile(specPath, "utf8"))).to.deep.equal({
      ...SPEC,
      title: "By the AI",
    });
  });

  it("refuses a spec with an unknown block and leaves the file as it was", async () => {
    const before = await readFile(specPath, "utf8");

    const refused = writeSchema.parse(
      (
        await client.put(`${BASE}/desk/spec`, {
          spec: {
            ...SPEC,
            pages: [{ ...SPEC.pages[0], tree: [{ type: "Nope" }] }],
          },
        })
      ).data,
    );

    expect(refused.ok).to.equal(false);
    expect(await readFile(specPath, "utf8")).to.equal(before);
  });

  it("refuses a from-page request that names no page, or replaces without the digest it read, and writes nothing", async () => {
    const answers = await Promise.all(
      [
        {},
        { path: "/books", replace: true },
        { path: "/books", ref: "/x" },
      ].map((body) => client.post(`${BASE}/from-page`, body)),
    );

    expect(answers.map((answer) => answer.status)).to.deep.equal([
      400, 400, 400,
    ]);
    expect(await readdir(join(base, "mockups"))).to.deep.equal(["desk"]);
  });

  it("lists the registered block types with their described options", async () => {
    const catalog = catalogSchema.parse(
      (await client.get(`${BASE}/schema/blocks`)).data,
    );
    const kpi = catalog.blocks.find((block) => block.type === "KpiCard");

    expect(kpi?.config).to.have.property("title");
  });
});
