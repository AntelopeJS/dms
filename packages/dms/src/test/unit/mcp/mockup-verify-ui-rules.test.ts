import type { JsonValue } from "@antelopejs/interface-dms/json";
import { expect } from "chai";
import {
  analyzePages,
  assemblePage,
  assembleReport,
  type MockupPageReport,
} from "../../../mcp/mockup-verify";
import { compileSpec, mockupNameSchema, parseSpec } from "../../../mockup";

/** The report of the only page of `source`, drawn with no finding. */
function pageOf(source: JsonValue): MockupPageReport {
  const read = parseSpec(JSON.stringify(source));
  if (!read.ok) throw new Error(JSON.stringify(read.issues));
  const [facts] = analyzePages(
    read.spec,
    compileSpec(mockupNameSchema.parse("demo"), read.spec),
  );
  if (facts === undefined) throw new Error("the spec draws no page");
  return assemblePage(
    {
      facts,
      drawn: true,
      console: [],
      requests: [],
      emptySketches: [],
      frame: {
        states: [],
        issues: [],
        sketches: [],
        overflow: [],
        components: {},
      },
    },
    { origin: "http://localhost:3001", restricted: false },
  );
}

describe("[unit] mockup_verify UI rule warnings", () => {
  it("warns, without failing the page, on words joined by a separator, two filled primary buttons, a coloured left border in a sketch and a sparkles icon in a composition, each at its pointer with its fix (fails a check that misses one, names no place, or turns ok false)", () => {
    const page = pageOf({
      version: 1,
      pages: [
        {
          id: "orders",
          title: "Orders",
          description: "Paid orders | refunds excluded",
          headerActions: [
            { label: "New order", color: "primary" },
            { label: "Export", color: "primary", variant: "solid" },
          ],
          tree: [
            {
              id: "note",
              type: "sketch",
              options: {
                html: '<p class="note">Paid <b>&middot;</b> Card</p>',
                css: ".note{padding:1rem;border-left:3px solid var(--ui-primary)}",
              },
            },
            {
              id: "hero",
              type: "Composition",
              options: {
                tree: {
                  component: "DmsIconWell",
                  props: { icon: "i-ph-sparkle", label: "Assistant" },
                },
              },
            },
          ],
        },
      ],
    });

    expect(page.warnings).to.have.lengthOf(5);
    expect(page.warnings[0]).to.match(
      /^\/pages\/0\/description: "Paid orders \| refunds excluded" joins words with "\|": write it as a phrase/,
    );
    expect(page.warnings[1]).to.match(
      /^\/pages\/0\/headerActions\/0, \/pages\/0\/headerActions\/1: 2 filled primary buttons on one page: keep one/,
    );
    expect(page.warnings[2]).to.match(
      /^\/pages\/0\/tree\/0\/options\/html: "Paid · Card" joins words with "·"/,
    );
    expect(page.warnings[3]).to.match(
      /^\/pages\/0\/tree\/0\/options\/css: "border-left: 3px solid var\(--ui-primary\)" draws a coloured left border: drop it/,
    );
    expect(page.warnings[4]).to.match(
      /^\/pages\/0\/tree\/1: the composition shows a sparkles icon: use an icon/,
    );
    expect(page.failures).to.deep.equal([]);
    expect(assembleReport("demo", { alerts: [] }, [page]).ok).to.equal(true);
  });

  it("stays silent on a date, a path, a product reference, a product named Sparkle, a range, a neutral divider, a gradient and a second primary button that is not filled (fails a check that flags every slash, dash or left border)", () => {
    const page = pageOf({
      version: 1,
      pages: [
        {
          id: "orders",
          title: "Orders",
          description:
            "Orders placed since 12/03/2026, as /orders/new lists them",
          headerActions: [
            { label: "New order", color: "primary" },
            { label: "Export", color: "primary", variant: "outline" },
            { label: "Print" },
          ],
          tree: [
            {
              id: "line",
              type: "sketch",
              options: {
                html: '<p class="line" title="SKU-1042/B">Sparkle water, SKU-1042/B, 2026-03-12, 10 – 20 units, and/or</p>',
                css: ".line{border-left:var(--border-width-thick) solid var(--ui-border-accented);background:linear-gradient(135deg,var(--dms-accent-gradient))}",
              },
            },
          ],
        },
      ],
    });

    expect(page.warnings).to.deep.equal([]);
  });
});
