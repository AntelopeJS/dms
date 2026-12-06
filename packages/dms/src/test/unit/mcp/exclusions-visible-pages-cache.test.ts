import { expect } from "chai";
import {
  VISIBLE_PAGES_TTL_MS,
  VisiblePagesCache,
} from "../../../mcp/exclusions";

const TENANT = "tenant-a";
const USER = "user-a";
const MAX_MEMBERS = 2;

function world() {
  const clock = { time: 0, version: 0 };
  let loads = 0;
  const cache = new VisiblePagesCache<number>(
    { now: () => clock.time, structure: () => clock.version },
    VISIBLE_PAGES_TTL_MS,
    MAX_MEMBERS,
  );
  const read = (tenant = TENANT, user = USER) =>
    cache.get(tenant, user, async () => {
      loads += 1;
      return loads;
    });
  return { clock, read, loads: () => loads, cache };
}

describe("[unit] the Hide fields from AI page keeps what each member may open", () => {
  it("looks the pages up once while they stay fresh (fails if every request looks them up)", async () => {
    const { clock, read, loads } = world();
    expect(await read()).to.equal(1);
    clock.time = VISIBLE_PAGES_TTL_MS - 1;
    expect(await read()).to.equal(1);
    expect(loads()).to.equal(1);
  });

  it("looks them up again once the time to live is over (fails if a role change never reaches the page)", async () => {
    const { clock, read } = world();
    await read();
    clock.time = VISIBLE_PAGES_TTL_MS;
    expect(await read()).to.equal(2);
  });

  it("looks them up again as soon as a page is registered or removed (fails if a module reload waits for the time to live)", async () => {
    const { clock, read } = world();
    await read();
    clock.version += 1;
    expect(await read()).to.equal(2);
    expect(await read()).to.equal(2);
  });

  it("keeps one answer per member of each workspace (fails if one member reads another's pages)", async () => {
    const { read } = world();
    expect(await read(TENANT, USER)).to.equal(1);
    expect(await read(TENANT, "user-b")).to.equal(2);
    expect(await read("tenant-b", USER)).to.equal(3);
  });

  it("keeps no failed lookup (fails if one error is answered until the time to live is over)", async () => {
    const { clock, cache } = world();
    const failed = cache.get(TENANT, USER, () =>
      Promise.reject(new Error("layout unreadable")),
    );
    await failed.catch((error: unknown) => {
      expect(String(error)).to.include("layout unreadable");
    });
    clock.time = 1;
    expect(await cache.get(TENANT, USER, async () => 7)).to.equal(7);
  });

  it("forgets the least recently read member past its size (fails if the cache grows with every member)", async () => {
    const { read } = world();
    await read(TENANT, "user-1");
    await read(TENANT, "user-2");
    await read(TENANT, "user-1");
    await read(TENANT, "user-3");
    expect(await read(TENANT, "user-1")).to.equal(1);
    expect(await read(TENANT, "user-2")).to.equal(4);
  });
});
