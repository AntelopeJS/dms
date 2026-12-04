import { expect } from "chai";
import {
  type BrowserContext,
  guardWrites,
  type Route,
  type WriteGuard,
} from "../../../mcp/page-verify";

const ORIGIN = "http://127.0.0.1:3000";

function unused(): never {
  throw new Error("The write guard used a context member it must not");
}

/** The verdict the guard gives each request: let through, or held back. */
async function verdictsOf(
  requests: Array<{ method: string; path: string }>,
): Promise<{ verdicts: string[]; guard: WriteGuard }> {
  let handler: ((route: Route) => Promise<void>) | undefined;
  const context: BrowserContext = {
    request: { get: unused, post: unused },
    newPage: unused,
    route: async (_url, next) => {
      handler = next;
    },
  };
  const guard: WriteGuard = { submit: false, writes: [] };
  await guardWrites(context, guard);
  const verdicts: string[] = [];
  for (const { method, path } of requests) {
    await handler?.({
      request: () => ({
        method: () => method,
        url: () => `${ORIGIN}${path}`,
        failure: () => null,
      }),
      continue: async () => {
        verdicts.push("through");
      },
      abort: async () => {
        verdicts.push("held");
      },
    });
  }
  return { verdicts, guard };
}

describe("[unit] page_verify write guard", () => {
  it("lets only the two feed paths through, whole: a write whose path merely ends like one, or names one in its query, stays held back (fails when the feed exception matches a suffix or the query)", async () => {
    const crafted = [
      { method: "POST", path: "/api/mockup/desk/spec/x/events/feed" },
      { method: "POST", path: "/other/api/mockup/desk/events/feed" },
      {
        method: "PUT",
        path: "/api/mockup/desk/spec?next=/api/mockup/desk/events/feed",
      },
      { method: "POST", path: "/api/mockup/Desk/events/feed" },
      { method: "POST", path: "/api/mockup/desk/events/feed/extra" },
    ];

    const { verdicts, guard } = await verdictsOf(crafted);

    expect(verdicts).to.deep.equal(crafted.map(() => "held"));
    expect(guard.writes).to.have.length(crafted.length);
  });

  it("lets the mockup viewer attach its event feeds, which write nothing, and holds back a real write (fails when the viewer compared against a mockup never receives its state)", async () => {
    const { verdicts, guard } = await verdictsOf([
      { method: "POST", path: "/api/mockup/desk/events/feed?viewer=1" },
      { method: "POST", path: "/api/mockup/events/created/feed" },
      { method: "POST", path: "/api/realtime/feed/close" },
      { method: "POST", path: "/api/mockup/desk/annotations" },
      { method: "PUT", path: "/api/mockup/desk/spec" },
    ]);

    expect(verdicts).to.deep.equal([
      "through",
      "through",
      "through",
      "held",
      "held",
    ]);
    expect(guard.writes).to.deep.equal([
      "POST /api/mockup/desk/annotations",
      "PUT /api/mockup/desk/spec",
    ]);
  });
});
