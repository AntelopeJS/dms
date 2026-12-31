import { expect } from "chai";
import { MCP_TOOLS } from "../../../mcp/tools";

describe("[unit] mockup MCP tools: their effects", () => {
  it("keeps the effects the descriptions promise: annotations, questions, read_spec, module_catalog, verify and build_run read, install_modules project, the rest builder", () => {
    const effects = Object.fromEntries(
      MCP_TOOLS.filter((tool) => tool.name.startsWith("mockup_")).map(
        (tool) => [tool.name, tool.effect],
      ),
    );

    expect(effects).to.deep.equal({
      mockup_annotations: "read",
      mockup_resolve_annotation: "builder",
      mockup_propose_reply: "builder",
      mockup_questions: "read",
      mockup_ask_question: "builder",
      mockup_question_answered: "builder",
      mockup_read_spec: "read",
      mockup_module_catalog: "read",
      mockup_install_modules: "project",
      mockup_write_spec: "builder",
      mockup_patch_spec: "builder",
      mockup_convert_to_component: "builder",
      mockup_link_component: "builder",
      mockup_from_page: "builder",
      mockup_apply_to_page: "builder",
      mockup_export_pdf: "builder",
      mockup_verify: "read",
      mockup_build_run: "read",
      mockup_report_build: "builder",
    });
  });
});
