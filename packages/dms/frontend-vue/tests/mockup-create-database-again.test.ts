import { effectScope, type EffectScope } from "vue";
import { afterEach, expect, it, vi } from "vitest";
import { createDatabaseApi } from "../layers/dms-ui/app/entries/mockups/database/api";
import { useDatabaseConnect } from "../layers/dms-ui/app/entries/mockups/database/connectFlow";
import type { AnalysisState } from "../layers/dms-ui/app/entries/mockups/database/types";
import { isObject } from "../layers/dms-core/app/utils/type-check";
import {
  FakeBuilder,
  fakeClock,
  PROPOSAL,
  URL_TYPED,
} from "./helpers/fake-builder";

type Outcome = Pick<AnalysisState, "status" | "proposal" | "error">;

const DONE: Outcome = { status: "done", proposal: PROPOSAL };
const NOTHING = { ...PROPOSAL, resources: [], open: [], mapped: [] };

let scope: EffectScope | undefined;

afterEach(() => scope?.stop());

/**
 * The connect flow over a builder that keeps the last analysis until another
 * one is started, as the real one does. `outcomeOf` gives what each analysis
 * leaves, none for one lost with the project's restart.
 */
function start(
  outcomeOf: (run: number, hasSchemas: boolean) => Outcome | undefined,
) {
  const builder = new FakeBuilder();
  const answer = builder.answer.bind(builder);
  let latest: Outcome | undefined;
  let runs = 0;
  builder.answer = (url, options = {}) => {
    if (url.endsWith("/database/analyse")) {
      runs += 1;
      const { body } = options;
      latest = outcomeOf(runs, isObject(body) && Array.isArray(body.schemas));
    }
    if (!url.endsWith("/database/analysis")) return answer(url, options);
    if (!latest) {
      throw Object.assign(new Error("none"), { data: { code: "not_found" } });
    }
    const progress = { relations: 3, described: 3 };
    return {
      ok: true,
      data: { id: `a${runs}`, connection: "shop", progress, ...latest },
    };
  };
  scope = effectScope();
  const flow = scope.run(() =>
    useDatabaseConnect(createDatabaseApi(builder.fetch), fakeClock()),
  );
  if (!flow) throw new Error("no flow");
  const connect = async (): Promise<string> => {
    await flow.connect("postgres", URL_TYPED);
    await vi.waitFor(() =>
      expect(["failed", "analysed"]).toContain(flow.phase.value.kind),
    );
    const { value } = flow.phase;
    return value.kind === "failed" ? value.failure.kind : value.kind;
  };
  return { builder, connect };
}

it.each<[string, Outcome, string]>([
  ["failed", { status: "failed", error: "statement timeout" }, "analysis"],
  ["found no table", { status: "done", proposal: NOTHING }, "empty"],
])(
  "analyses a database again when it is connected again after its analysis %s (fails when the builder's last answer is repeated until it restarts)",
  async (_what, first, failure) => {
    const { builder, connect } = start((run) => (run === 1 ? first : DONE));

    expect(await connect()).toBe(failure);
    expect(await connect()).toBe("analysed");
    expect(builder.to("POST", "/database/analyse")).toHaveLength(2);
  },
);

it("answers the schemas question again when the project restarts during the analysis (fails when it waits fifteen minutes for an answer already given)", async () => {
  const question: Outcome = {
    status: "done",
    proposal: {
      ...NOTHING,
      open: [
        {
          id: "schemas",
          kind: "schemas",
          options: [{ value: "public", title: "public (300)" }],
        },
      ],
    },
  };
  const LOST = 2;
  const { builder, connect } = start((run, hasSchemas) => {
    if (run === LOST) return undefined;
    return hasSchemas ? DONE : question;
  });

  expect(await connect()).toBe("analysed");
  expect(builder.to("POST", "/database/analyse")).toHaveLength(4);
});
