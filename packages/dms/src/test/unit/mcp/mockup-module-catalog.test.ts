import { expect } from "chai";
import { z } from "zod";
import { getConfig } from "../../../config";
import { isToolAllowed } from "../../../mcp/access";
import { createModuleCatalogTool } from "../../../mcp/tools/mockup-module-catalog";
import { loadModuleContext } from "../../../mockup";
import { describeCatalog } from "../../../store";
import {
  answer,
  mockupTool,
  NAME,
  run,
  useWorkspace,
  writeAnswerSchema,
} from "../../helpers/mockup-mcp";
import {
  moduleContext,
  saasContext,
  TEST_CATALOG,
} from "../../helpers/mockup-modules";

const registeredTool = mockupTool("mockup_module_catalog");
const write = mockupTool("mockup_write_spec");

const answerSchema = z.object({
  modules: z.array(
    z.object({
      id: z.string(),
      package: z.string(),
      category: z.string(),
      description: z.string().optional(),
      installed: z.boolean(),
      provides: z
        .object({
          tenancy: z.literal(true).optional(),
          root: z.object({ id: z.string(), title: z.string() }).optional(),
          pages: z.array(z.object({ id: z.string() })),
          extensions: z.array(
            z.object({ name: z.string(), target: z.string() }),
          ),
          settings: z.array(z.object({ id: z.string(), kind: z.string() })),
        })
        .optional(),
    }),
  ),
});

const REMOTE_URL = "https://catalog.example.test/mockup-modules.json";

const REMOTE_CATALOG = {
  version: 1,
  modules: [
    {
      id: "saas",
      package: "@antelopejs/dms-saas",
      icon: "i-ph-buildings",
      category: "business",
    },
    {
      id: "crm",
      package: "@antelopejs/dms-crm",
      icon: "i-ph-address-book",
      category: "business",
    },
  ],
};

/** The tool over the unit catalog, saas running, and an npm that knows only the packages in `described`. */
function toolOver(described: ReadonlyMap<string, string>) {
  return createModuleCatalogTool(async () => {
    const context = saasContext();
    const catalog = await describeCatalog(
      TEST_CATALOG,
      "/project",
      "cached",
      async (packageName) => described.get(packageName),
    );
    return { ...context, catalog };
  });
}

describe("[unit] mockup_module_catalog", () => {
  useWorkspace();

  it("is served in Safe mode, since it only reads", () => {
    expect(registeredTool.effect).to.equal("read");
    expect(isToolAllowed(registeredTool, "safe")).to.equal(true);
  });

  it("answers each module with its npm description, whether it runs, and what an installed one registers, with no manifest field (fails when a manifest summary is still answered, the description is dropped, or an installed module provides nothing)", async () => {
    const tool = toolOver(
      new Map([["@antelopejs/dms-saas", "Workspaces and billing"]]),
    );
    const { modules } = await answer(tool, {}, answerSchema);

    expect(modules.map((module) => module.id)).to.deep.equal(
      TEST_CATALOG.map((entry) => entry.id),
    );
    expect(modules.every((module) => !("manifest" in module))).to.equal(true);
    const saas = modules.find((module) => module.id === "saas");
    expect(saas).to.deep.include({
      package: "@antelopejs/dms-saas",
      category: "business",
      description: "Workspaces and billing",
      installed: true,
    });
    expect(saas?.provides?.tenancy).to.equal(true);
    expect(saas?.provides?.root?.title).to.equal("SaaS");
    expect(saas?.provides?.settings.map((entry) => entry.id)).to.deep.equal([
      "settings.workspace.billing",
      "settings.workspace.data-export",
      "settings.workspace.general",
    ]);
    expect(saas?.provides?.extensions).to.deep.equal([
      { name: "MembersExtension", target: "settings.workspace.members" },
    ]);
    const mailing = modules.find((module) => module.id === "mailing");
    expect(mailing).to.deep.equal({
      id: "mailing",
      package: "@antelopejs/dms-mailing",
      category: "communication",
      installed: false,
    });
  });

  it("leaves the description out of a module whose package npm cannot describe, rather than inventing one (fails when an empty or placeholder description is answered)", async () => {
    const { modules } = await answer(toolOver(new Map()), {}, answerSchema);

    expect(
      modules.every((module) => module.description === undefined),
    ).to.equal(true);
  });

  it("serves the modules without any running when the project holds none of them (fails when an uninstalled module claims to provide)", async () => {
    const tool = createModuleCatalogTool(async () => moduleContext());
    const { modules } = await answer(tool, {}, answerSchema);

    expect(modules.every((module) => !module.installed)).to.equal(true);
    expect(modules.every((module) => module.provides === undefined)).to.equal(
      true,
    );
  });

  describe("with a remote catalog", () => {
    const realFetch = globalThis.fetch;
    let store: ReturnType<typeof getConfig>["store"];

    beforeEach(() => {
      store = getConfig().store;
      getConfig().store = { catalogUrl: REMOTE_URL };
      globalThis.fetch = async (input) => {
        expect(String(input)).to.equal(REMOTE_URL);
        return new Response(JSON.stringify(REMOTE_CATALOG));
      };
    });

    afterEach(() => {
      globalThis.fetch = realFetch;
      getConfig().store = store;
    });

    it("lists the remote catalog's modules through the same loader as the store (fails when the tool reads only the bundled catalog)", async () => {
      const tool = createModuleCatalogTool((modules) =>
        loadModuleContext(modules),
      );
      const { modules } = await answer(tool, {}, answerSchema);

      expect(modules.map((module) => module.id)).to.deep.equal(["saas", "crm"]);
    });

    it("validates a spec that lists an id only the remote catalog has, and refuses one that lists an id only the bundled catalog has (fails when spec ids are checked against the bundled file)", async () => {
      const accepted = await run(write, {
        mockup: NAME,
        spec: { version: 1, modules: ["crm"], pages: [] },
      });
      const refused = await run(write, {
        mockup: NAME,
        spec: { version: 1, modules: ["mailing"], pages: [] },
      });

      expect(accepted.isError, accepted.text).to.equal(false);
      expect(writeAnswerSchema.parse(JSON.parse(accepted.text)).ok).to.equal(
        true,
      );
      const refusal = writeAnswerSchema.parse(JSON.parse(refused.text));
      expect(refusal.ok).to.equal(false);
      expect(refusal.errors.map((error) => error.path)).to.deep.equal([
        "/modules/0",
      ]);
      expect(refusal.errors[0]?.message).to.contain("saas, crm");
    });
  });
});
