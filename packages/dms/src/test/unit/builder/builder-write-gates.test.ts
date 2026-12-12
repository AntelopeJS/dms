import { ImplementInterface } from "@antelopejs/interface-core";
import type { JsonValue } from "@antelopejs/interface-dms/json";
import * as Builder from "@antelopejs/interface-dms-builder";
import { expect } from "chai";
import { z } from "zod";
import * as implementation from "../../../implementations/dms-builder";
import { judgedWriter } from "../../../mcp/tools";
import { BUILDER_WRITER } from "../../../mockup";
import { defined } from "../../helpers/defined";
import { mockupTool, run } from "../../helpers/mockup-mcp";
import { CONNECT_CHECK } from "./helpers/block-requests";
import {
  freshMappedApp,
  installShopCatalog,
  ordersPage,
  pageSource,
  removeShopCatalog,
} from "./helpers/table-view-shop";
import { expectOk } from "./harness";
import { OP_TIMEOUT } from "./mapped-database";

type Options = Record<string, JsonValue>;

interface NewBlock {
  type: string;
  controller?: string;
  config: Options;
}

/** A block one check of the builder refuses, as each kind of write sends it. */
interface BadBlock {
  check: string;
  /** The block, written new. */
  block: () => Promise<NewBlock>;
  /** Puts a block on the orders page, and answers its path and the patch the check refuses on it. */
  patched: () => Promise<{ path: string; patch: Options }>;
  /** Where the refusal points, under the options. */
  pointer: string;
}

/** What a write answered: the pointers of its `invalid_config` refusal, if it was one. */
interface Answer {
  text: string;
  refused: string[] | undefined;
}

/**
 * A tool that writes block options, sending `bad` as it takes options: its
 * answer, where it holds the options, and the page source before the write.
 */
interface BlockWriter {
  tool: string;
  write: (
    bad: BadBlock,
  ) => Promise<{ answer: Answer; options: string; page: string }>;
}

const RefusalSchema = z.object({
  ok: z.literal(false),
  error: z.object({
    code: z.literal("invalid_config"),
    issues: z.array(z.object({ pointer: z.string() })),
  }),
});

async function ordersRef(): Promise<string> {
  const orders = (await Builder.ListResources()).find(
    (resource) => resource.tableName === "orders",
  );
  return defined(orders).ref;
}

const BAD_BLOCKS: BadBlock[] = [
  {
    check: "a request outside the page's data API",
    block: async () => ({
      type: "KpiCard",
      config: {
        title: "Leak",
        fetchUrl: CONNECT_CHECK,
        fetchUrlMethod: "POST",
      },
    }),
    patched: async () => {
      const { ref } = await ordersPage();
      expectOk(
        await Builder.AddBlock({
          page: ref,
          name: "leak",
          type: "KpiCard",
          config: { title: "Leak", fetchUrl: CONNECT_CHECK },
        }),
        "AddBlock leak",
      );
      return { path: `${ref}#leak`, patch: { fetchUrlMethod: "POST" } };
    },
    pointer: "/fetchUrl",
  },
  {
    check: "a TableView kanban its registration throws on",
    block: async () => ({
      type: "TableView",
      controller: await ordersRef(),
      config: { kanban: { groupByField: "channel" } },
    }),
    patched: async () => ({
      path: `${(await ordersPage()).ref}#table`,
      patch: { kanban: { groupByField: "channel" } },
    }),
    pointer: "/kanban/groupByField",
  },
];

function answerOf(text: string): Answer {
  const refusal = RefusalSchema.safeParse(JSON.parse(text));
  return {
    text,
    refused: refusal.data?.error.issues.map(({ pointer }) => pointer),
  };
}

async function mcp(tool: string, args: JsonValue): Promise<Answer> {
  return answerOf((await run(mockupTool(tool), args)).text);
}

const WRITERS: BlockWriter[] = [
  {
    tool: "builder_add_block",
    write: async (bad) => {
      const { ref } = await ordersPage();
      const page = await pageSource();
      const answer = await mcp("builder_add_block", {
        page: ref,
        name: "bad",
        ...(await bad.block()),
      });
      return { answer, options: "/config", page };
    },
  },
  {
    tool: "builder_compose_page",
    write: async (bad) => {
      const { ref } = await ordersPage();
      const page = await pageSource();
      const answer = await mcp("builder_compose_page", {
        pageRef: ref,
        blocks: [{ name: "bad", ...(await bad.block()) }],
      });
      return { answer, options: "/blocks/0/config", page };
    },
  },
  {
    tool: "builder_configure_block",
    write: async (bad) => {
      const { path, patch } = await bad.patched();
      const page = await pageSource();
      const answer = await mcp("builder_configure_block", { path, patch });
      return { answer, options: "/patch", page };
    },
  },
  {
    tool: "mockup_apply_to_page",
    write: async (bad) => {
      const { ref } = await ordersPage();
      const live = await Builder.GetPageStructure(ref);
      if (!live.ok) throw new Error(JSON.stringify(live.error));
      const { blocks, version } = live.data;
      const page = await pageSource();
      const written = await judgedWriter(BUILDER_WRITER).setPageBlocks(
        ref,
        {
          blocks: [
            ...blocks.map(({ name }) => ({ name, preserve: true })),
            { name: "bad", ...(await bad.block()) },
          ],
        },
        { expectedVersion: version },
      );
      const answer = answerOf(JSON.stringify(written));
      return { answer, options: `/blocks/${blocks.length}/config`, page };
    },
  },
];

describe("[unit] every builder tool that writes block options runs every block check", function () {
  this.timeout(OP_TIMEOUT);

  before(() => {
    ImplementInterface(Builder, implementation);
    installShopCatalog();
  });
  beforeEach(freshMappedApp);
  after(removeShopCatalog);

  for (const writer of WRITERS) {
    for (const bad of BAD_BLOCKS) {
      it(`${writer.tool} refuses ${bad.check} with invalid_config and writes nothing (fails when ${writer.tool} skips that check)`, async () => {
        const { answer, options, page } = await writer.write(bad);

        expect(answer.refused, answer.text).to.include(
          `${options}${bad.pointer}`,
        );
        expect(await pageSource(), "the page is left as it was").to.equal(page);
      });
    }
  }
});
