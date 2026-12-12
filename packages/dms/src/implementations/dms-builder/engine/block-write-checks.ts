import type {
  BlockDraft,
  BlockNode,
  ConfigObject,
  OpResult,
  ValidationIssue,
} from "@antelopejs/interface-dms-builder";
import { type BlockWriteBase, requestTargetIssues } from "./request-targets";
import { tableViewOptionIssues } from "./table-view-checks";

/**
 * Every check a block an agent writes passes before the builder writes it,
 * and the only list of them: `builder_add_block`, `builder_configure_block`,
 * `builder_compose_page` and `mockup_apply_to_page` each call it, so a check
 * added here covers all four.
 *
 * - The request targets: a URL that sends a request outside the page's own
 *   data API, or a link that would run a script.
 * - The TableView options: a `kanban` or `grouped` display its registration
 *   throws on.
 *
 * @param block The block's type and the resource it reads, when it has one
 * @param config The options the write sends
 * @param base What they land on
 * @param pointer Where `config` sits in the operation's input
 */
export function blockWriteIssues(
  block: { type?: string; controller?: string },
  config: ConfigObject,
  base: BlockWriteBase,
  pointer: string,
): ValidationIssue[] {
  return [
    ...requestTargetIssues(config, base, pointer),
    ...tableViewOptionIssues(block, config, pointer),
  ];
}

/**
 * The {@link blockWriteIssues} of each block a whole-page draft writes, over
 * the live block of its name among its siblings. A `preserve` block is
 * written as it stands, so it is not judged; its children are.
 *
 * @param blocks The draft's blocks
 * @param live The live page's blocks the draft is written over
 * @param pointer Where `blocks` sits in the draft
 */
export function draftWriteIssues(
  blocks: readonly BlockDraft[],
  live: readonly BlockNode[],
  pointer = "/blocks",
): ValidationIssue[] {
  return blocks.flatMap((block, index) => {
    const at = `${pointer}/${index}`;
    const current = live.find(({ name }) => name === block.name);
    const own =
      block.preserve === true
        ? []
        : blockWriteIssues(
            block,
            block.config ?? {},
            { kind: "draft", live: current, block: at },
            `${at}/config`,
          );
    return [
      ...own,
      ...draftWriteIssues(
        block.children ?? [],
        current?.children ?? [],
        `${at}/children`,
      ),
    ];
  });
}

/** The `invalid_config` refusal of `issues`, or `undefined` when there are none. */
export function blockWriteRefusal(
  issues: ValidationIssue[],
): OpResult<never> | undefined {
  return issues.length === 0
    ? undefined
    : { ok: false, error: { code: "invalid_config", issues } };
}
