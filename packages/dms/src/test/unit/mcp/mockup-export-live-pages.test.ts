import { ImplementInterface } from "@antelopejs/interface-core";
import { CustomComponent } from "@antelopejs/interface-dms/base/custom";
import * as pageInterface from "@antelopejs/interface-dms/page";
import * as permissionsInterface from "@antelopejs/interface-dms/permissions";
import * as permissionsResolverInterface from "@antelopejs/interface-dms/permissions-resolver";
import { expect } from "chai";
import * as pageImpl from "../../../implementations/dms/page";
import * as permissionsImpl from "../../../implementations/dms/permissions";
import * as permissionsResolverImpl from "../../../implementations/dms/permissions-resolver";
import { planRequest } from "../../../mcp/mockup-export";
import { defaultMockupsDir, mockupNameSchema } from "../../../mockup";
import {
  restoreAiConfig,
  underStructureOnly,
} from "../../helpers/action-tools";
import { mockupTool, NAME, run, useWorkspace } from "../../helpers/mockup-mcp";
import {
  definePage,
  registerPage,
} from "../interfaces/dms/page-extension.helpers";

const TARGET = "pages.export-live";
const SECTION = { type: "Section", options: { title: "Note" } };

async function plan(writesFile: boolean) {
  const planned = await planRequest(
    {
      name: mockupNameSchema.parse(NAME),
      mockupsDir: defaultMockupsDir(),
      origin: "http://localhost:3001",
      options: { annotations: false, includeSchema: false },
    },
    writesFile,
  );
  if (!planned.ok) throw new Error(planned.message);
  return {
    screens: planned.screens,
    drawn: planned.capture.pages.map(({ id }) => id),
    withBlocks: planned.capture.pages.flatMap(({ id, hasBlocks }) =>
      hasBlocks ? [id] : [],
    ),
  };
}

describe("[unit] the pages a mockup export draws", () => {
  useWorkspace();

  before(async () => {
    ImplementInterface(permissionsInterface, permissionsImpl);
    ImplementInterface(permissionsResolverInterface, permissionsResolverImpl);
    ImplementInterface(pageInterface, pageImpl);
    class Target extends definePage("export-live") {
      static content = CustomComponent("Content").meta({ name: "Content" });
    }
    await registerPage(Target);
  });

  after(restoreAiConfig);

  it("prints a page that draws a registered page's real blocks without its picture while agents see no row value, and draws it otherwise (fails when the PDF an agent can read shows it, or when a page of sample data or a picture kept from the project's files is left out too)", async () => {
    const written = await run(mockupTool("mockup_write_spec"), {
      mockup: NAME,
      spec: {
        version: 1,
        pages: [
          { id: "home", title: "Home", description: "Home.", tree: [SECTION] },
          { id: "live", title: "Live", extends: TARGET, tree: [SECTION] },
        ],
      },
    });
    expect(written.isError, written.text).to.equal(false);

    const strict = await underStructureOnly(() => plan(true));
    const viewer = await underStructureOnly(() => plan(false));
    const open = await plan(true);

    expect(strict.screens).to.have.members(["home", "live"]);
    expect(strict.drawn).to.deep.equal(["home"]);
    expect(viewer.drawn).to.have.members(["home", "live"]);
    expect(open.drawn).to.have.members(["home", "live"]);
  });

  it("waits for the real blocks of a page that adds none of its own, as Sync from build leaves it, and for none on an empty page (fails when the picture is taken before the viewer drew the page)", async () => {
    const written = await run(mockupTool("mockup_write_spec"), {
      mockup: NAME,
      spec: {
        version: 1,
        pages: [
          { id: "empty", title: "Empty", description: "Empty.", tree: [] },
          { id: "live", title: "Live", extends: TARGET, tree: [] },
        ],
      },
    });
    expect(written.isError, written.text).to.equal(false);

    expect((await plan(false)).withBlocks).to.deep.equal(["live"]);
  });
});
