import { z } from "zod";
import { RegisterBlockType } from "@antelopejs/interface-dms/base/block-types";
import { expect } from "chai";
import { WARNING_TITLE_MAX } from "../../../mockup";
import {
  ROWS,
  WRITING,
  compiled,
  describeIssueText,
  entityRows,
  form,
  pages,
  resourceForm,
  rowPage,
  spec,
  table,
} from "../../helpers/mockup-issues";

describeIssueText(
  "[unit] mockup issue text: blocks, forms, links, entities and sketches",
  [
    ["an unknown block type", () => compiled(spec([{ type: "NoSuchBlock" }]))],
    [
      "an unknown component name",
      () => compiled(spec([{ componentName: "no-such-component" }])),
    ],
    ["a block with no type", () => compiled(spec([{}]))],
    [
      "two children with one id",
      () =>
        compiled(
          spec([
            {
              type: "VStack",
              children: [
                { id: "x", type: "Section" },
                { id: "x", type: "Section" },
              ],
            },
          ]),
        ),
    ],
    [
      "a block no container takes a child in",
      () =>
        compiled(
          spec([
            {
              type: "KpiCard",
              options: { title: "x" },
              children: [{ type: "Section" }],
            },
          ]),
        ),
    ],
    [
      "a block with block options takes a child no option names",
      () =>
        compiled(
          spec([
            {
              type: "ChartCard",
              options: { title: "x" },
              children: [{ id: "other", type: "Section" }],
            },
          ]),
        ),
    ],
    [
      "a child a container does not accept",
      () => compiled(spec([{ type: "Grid", children: [{ type: "Section" }] }])),
    ],
    [
      "a block that needs a controller class",
      () => {
        RegisterBlockType({
          type: "MockupTestController",
          componentName: "mockup-test-controller",
          meta: { name: "Controller" },
          controllerArg: true,
          schema: z.object({}),
        });
        return compiled(spec([{ type: "MockupTestController" }]));
      },
    ],
    [
      "an option the block's schema refuses",
      () => compiled(spec([{ type: "KpiCard", options: { title: 1 } }])),
    ],
    [
      "a link to a page the spec lacks",
      () =>
        compiled(
          spec(
            [],
            {},
            {
              headerActions: [
                { label: "Go", target: { type: "page", url: "page:ghost" } },
              ],
            },
          ),
        ),
    ],
    [
      "a form with no fixture to read",
      () => compiled(spec([resourceForm({ fetchUrl: "/record" })], {})),
    ],
    [
      "a form that saves somewhere",
      () =>
        compiled(
          spec([resourceForm({ submitUrl: "/save" })], { order: ROWS[0] }),
        ),
    ],
    [
      "a form field whose type is no id",
      () => compiled(spec([form({ fields: [{ id: "a", type: 1 }] })])),
    ],
    [
      "a form field of an unknown data type",
      () => compiled(spec([form({ fields: [{ id: "a", type: "strng" }] })])),
    ],
    [
      "a form field of a data type with no input",
      () => compiled(spec([form({ fields: [{ id: "a", type: "relation" }] })])),
    ],
    [
      "a form field with no type",
      () =>
        compiled(
          spec([
            form({
              fields: [
                {
                  id: "a",
                  component: { componentName: "dms-input-text", options: {} },
                },
              ],
            }),
          ]),
        ),
    ],
    [
      "a section that holds fields and names them",
      () =>
        compiled(
          spec([
            form({
              fields: [{ id: "a", type: "string" }],
              sections: [{ id: "s", label: "S", fields: [], fieldIds: ["a"] }],
            }),
          ]),
        ),
    ],
    [
      "a section that names a field the form lacks",
      () =>
        compiled(
          spec([
            form({
              fields: [{ id: "a", type: "string" }],
              sections: [{ id: "s", label: "S", fieldIds: ["ghost"] }],
            }),
          ]),
        ),
    ],
    [
      "a row page form in the wrong mode",
      () =>
        compiled(
          pages(
            {
              id: "home",
              title: "Home",
              fixtures: { orders: ROWS },
              tree: [
                table({
                  rowActions: { edit: true },
                  formContainer: {
                    type: "page",
                    pages: { edit: { urlSlug: "page:edit", customPage: true } },
                  },
                }),
              ],
            },
            rowPage("view", "edit"),
          ),
        ),
    ],
    [
      "an option that writes on a read-only connection",
      () =>
        compiled(
          spec(
            [WRITING],
            { orders: ROWS },
            {},
            {
              data: { connection: "crm", access: "read" },
            },
          ),
        ),
    ],
    [
      "a ref to an entity no spec has",
      () =>
        compiled(
          entityRows("orders", [], {
            entities: {
              orders: {
                fields: { customerId: { type: "ref", to: "clients" } },
              },
            },
          }),
        ),
    ],
    [
      "a fixture of an entity no spec has",
      () => compiled(entityRows("ghost", [])),
    ],
    [
      "a row field its entity does not declare",
      () => compiled(entityRows("orders", [{ id: "o1", nope: 1 }])),
    ],
    [
      "a row value of the wrong type",
      () => compiled(entityRows("orders", [{ id: "o1", total: "ten" }])),
    ],
    [
      "two tenants with one id",
      () =>
        compiled(
          entityRows("orders", [], {
            fixtures: {
              tenants: [
                { id: "acme", name: "Acme" },
                { id: "acme", name: "Acme again" },
              ],
            },
          }),
        ),
    ],
    [
      "a row whose tenant is none",
      () =>
        compiled(
          entityRows("orders", [{ id: "o1", total: 1, tenantId: "ghost" }], {
            entities: {
              orders: {
                tenantScoped: true,
                fields: { total: { type: "number" } },
              },
            },
            fixtures: { tenants: [{ id: "acme", name: "Acme" }] },
          }),
        ),
    ],
    [
      "two blocks with one stamped id",
      () =>
        compiled(
          spec([
            { id: "b-aaaaaaaa", type: "Section" },
            { id: "b-aaaaaaaa", type: "Section" },
          ]),
        ),
    ],
    [
      "a sketch that holds forbidden markup",
      () =>
        compiled(
          spec([{ type: "sketch", options: { html: "<script>1</script>" } }]),
        ),
    ],
    [
      "a sketch that holds blocks",
      () =>
        compiled(
          spec([
            {
              type: "sketch",
              options: { html: "<p>x</p>" },
              children: [{ type: "Section" }],
            },
          ]),
        ),
    ],
    [
      "a sketch with an option of the wrong kind",
      () => compiled(spec([{ type: "sketch", options: { html: 1 } }])),
    ],
    [
      "a sidebar widget that holds forbidden markup",
      () =>
        compiled({
          version: 1,
          sidebar: { widgets: [{ id: "w", html: "<script>1</script>" }] },
          pages: [],
        }),
    ],
    [
      "a layout region that holds forbidden markup",
      () =>
        compiled({
          version: 1,
          layouts: [
            { id: "k", title: "K", header: { html: "<script>1</script>" } },
          ],
          pages: [],
        }),
    ],
  ],
);

describe("[unit] mockup issue text: what the write tools keep", () => {
  it("keeps the agent's sentence beside the title and the hint (fails when the short text replaces what the write tools answer)", () => {
    const [issue] = compiled(spec([{ type: "NoSuchBlock" }]));

    expect(issue.title).to.equal('Unknown block type "NoSuchBlock"');
    expect(issue.hint).to.equal("Use a registered block type");
    expect(issue.message).to.match(
      /^no block type is registered as "NoSuchBlock" in DMS \S+: a spec that uses it needs the module that registers it, or a newer DMS$/,
    );
  });

  it("clips a long id so a row stays on one line (fails when a title or a hint holds the whole id)", () => {
    const [issue] = compiled(spec([{ type: `Block${"X".repeat(200)}` }]));

    expect(issue.title.length).to.be.at.most(WARNING_TITLE_MAX);
    expect(issue.title.endsWith("…")).to.equal(true);
  });
});
