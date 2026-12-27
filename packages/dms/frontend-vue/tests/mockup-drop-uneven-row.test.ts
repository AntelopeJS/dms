import { expect, it } from "vitest";
import {
  dropTarget,
  type MockupDropContext,
} from "../layers/dms-ui/app/entries/utils/mockupDrop";

const ROW = "/pages/0/tree/0";
const block = (type: string, container = false) => ({
  type,
  componentName: type,
  meta: { name: type },
  config: {},
  defaults: {},
  container,
});

/** A row of a tall and a short block, centred on it as an HStack does by default. */
const CONTEXT: MockupDropContext = {
  page: 0,
  spec: {
    pages: [
      {
        id: "home",
        title: "Home",
        tree: [
          {
            type: "HStack",
            children: [
              { id: "tall", type: "KpiCard" },
              { id: "short", type: "KpiCard" },
            ],
          },
        ],
      },
    ],
  },
  catalog: new Map([
    ["HStack", block("HStack", true)],
    ["KpiCard", block("KpiCard")],
  ]),
  paths: {
    "block-0": ROW,
    "block-0.tall": `${ROW}/children/0`,
    "block-0.short": `${ROW}/children/1`,
  },
  blocks: [
    { path: "block-0", rect: { x: 0, y: 0, width: 500, height: 200 } },
    { path: "block-0.tall", rect: { x: 0, y: 0, width: 240, height: 200 } },
    { path: "block-0.short", rect: { x: 260, y: 60, width: 240, height: 80 } },
  ],
};

it.each([
  ["level with the short block", 100],
  ["under the short block", 180],
])(
  "inserts a block where its line is drawn, before the tall block, %s (fails when it lands after the short one)",
  (_where, y) => {
    expect(
      dropTarget(CONTEXT, { kind: "add", type: "KpiCard" }, { x: 40, y }),
    ).toMatchObject({ parent: ROW, index: 0, line: { x: -3 } });
  },
);
