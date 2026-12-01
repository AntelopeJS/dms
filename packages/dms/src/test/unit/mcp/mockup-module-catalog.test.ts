import { expect } from "chai";
import { z } from "zod";
import { isToolAllowed } from "../../../mcp/access";
import { getConfig } from "../../../config";
import { bundledCatalog } from "../../../store";
import { answer, mockupTool } from "../../helpers/mockup-mcp";

const catalogTool = mockupTool("mockup_module_catalog");

const answerSchema = z.object({
  modules: z.array(
    z.object({
      id: z.string(),
      package: z.string(),
      category: z.string(),
      title: z.string().optional(),
      purpose: z.string().optional(),
      manifest: z
        .object({
          tenancy: z.boolean(),
          widgets: z.array(z.string()),
          settings: z.array(z.string()),
        })
        .nullable(),
    }),
  ),
});

const REMOTE_URL = "https://catalog.example.test/modules.json";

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

describe("[unit] mockup_module_catalog", () => {
  it("is served in Safe mode, since it only reads", () => {
    expect(catalogTool.effect).to.equal("read");
    expect(isToolAllowed(catalogTool, "safe")).to.equal(true);
  });

  it("lists every module of the bundled catalog with its package, purpose and manifest (fails when a catalog module is left out or its manifest is not summed up)", async () => {
    const { modules } = await answer(catalogTool, {}, answerSchema);

    expect(modules.map((module) => module.id)).to.deep.equal(
      bundledCatalog().map((entry) => entry.id),
    );
    expect(modules.find((module) => module.id === "saas")).to.deep.equal({
      id: "saas",
      package: "@antelopejs/dms-saas",
      category: "business",
      title: "SaaS",
      purpose: "Workspaces, plans and subscription billing.",
      manifest: {
        tenancy: true,
        widgets: ["saas:workspace-switcher"],
        settings: [
          "settings.workspace.general",
          "settings.workspace.billing",
          "settings.workspace.data-export",
        ],
      },
    });
    expect(
      modules.find((module) => module.id === "ai")?.manifest,
    ).to.deep.equal({ tenancy: false, widgets: [], settings: [] });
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

    it("lists the remote catalog's modules, a module with no manifest in this version answered with none (fails when the tool reads only the bundled catalog)", async () => {
      const { modules } = await answer(catalogTool, {}, answerSchema);

      expect(modules.map((module) => module.id)).to.deep.equal(["saas", "crm"]);
      expect(modules[1]).to.deep.equal({
        id: "crm",
        package: "@antelopejs/dms-crm",
        category: "business",
        manifest: null,
      });
    });
  });
});
